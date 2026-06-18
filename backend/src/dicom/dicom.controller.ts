import {
  Controller,
  Get,
  Param,
  Query,
  Res,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { PacsService } from './services/pacs.service';
import { DeidentificationService } from './services/deidentification.service';
import { PixelDataInfo } from './types/dicom.types';

interface VolumeResponse {
  volume: number[];
  info: PixelDataInfo & { depth: number };
  slices: Array<{
    instanceNumber: number;
    imagePositionPatient: number[];
  }>;
}

@Controller('api/dicom')
export class DicomController {
  private readonly logger = new Logger(DicomController.name);

  constructor(
    private readonly pacsService: PacsService,
    private readonly deidentificationService: DeidentificationService,
  ) {}

  @Get('studies')
  async getStudies() {
    try {
      const studies = await this.pacsService.listStudies();
      if (studies.length === 0) {
        this.logger.log('No studies found in PACS, returning mock info');
        return [
          {
            studyInstanceUID: '1.2.826.0.1.9999.STUDY.1',
            studyDate: '20240101',
            studyDescription: 'Mock CT Study',
            modalities: ['CT'],
            numberOfSeries: 1,
            numberOfInstances: 64,
          },
        ];
      }
      return studies;
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  @Get('studies/:studyUID/series')
  async getSeries(@Param('studyUID') studyUID: string) {
    try {
      const series = await this.pacsService.listSeries(studyUID);
      if (series.length === 0) {
        return [
          {
            seriesInstanceUID: '1.2.826.0.1.9999.SERIES.1',
            studyInstanceUID: studyUID,
            seriesNumber: 1,
            seriesDescription: 'Mock CT Series',
            modality: 'CT',
            numberOfInstances: 64,
            rows: 256,
            columns: 256,
            bitsAllocated: 16,
            pixelSpacing: '1.0\\1.0',
            sliceThickness: '1.0',
          },
        ];
      }
      return series;
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  @Get('studies/:studyUID/series/:seriesUID/instances')
  async getInstances(
    @Param('studyUID') studyUID: string,
    @Param('seriesUID') seriesUID: string,
  ) {
    try {
      return await this.pacsService.listInstances(studyUID, seriesUID);
    } catch (error) {
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  @Get('studies/:studyUID/series/:seriesUID/instances/:instanceUID')
  async getSanitizedInstance(
    @Param('studyUID') studyUID: string,
    @Param('seriesUID') seriesUID: string,
    @Param('instanceUID') instanceUID: string,
    @Res() res: Response,
  ) {
    try {
      this.logger.debug(`Fetching sanitized instance: ${instanceUID}`);
      const rawBuffer = await this.pacsService.fetchInstanceRaw(studyUID, seriesUID, instanceUID);
      const { sanitizedBuffer, pixelDataInfo } =
        this.deidentificationService.streamDeidentify(rawBuffer);

      res.set({
        'Content-Type': 'application/dicom',
        'Content-Length': sanitizedBuffer.length,
        'X-Pixel-Info': JSON.stringify(pixelDataInfo),
      });
      res.send(sanitizedBuffer);
    } catch (error) {
      this.logger.error(`Failed to get instance ${instanceUID}: ${error.message}`);
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  @Get('studies/:studyUID/series/:seriesUID/volume')
  async getVolume(
    @Param('studyUID') studyUID: string,
    @Param('seriesUID') seriesUID: string,
  ): Promise<VolumeResponse> {
    try {
      this.logger.log(`Fetching volume for series: ${seriesUID}`);

      let rawBuffers: Buffer[];
      let volumeInfo: PixelDataInfo & { depth: number };
      const slicesMeta: Array<{ instanceNumber: number; imagePositionPatient: number[] }> = [];

      try {
        rawBuffers = await this.pacsService.fetchSeriesRaw(studyUID, seriesUID);
        if (rawBuffers.length === 0) {
          throw new Error('No instances fetched');
        }
      } catch (pacsError) {
        this.logger.warn(
          `Failed to fetch from PACS (${pacsError.message}), using mock data`,
        );
        const mock = await this.pacsService.getMockSeriesRaw();
        rawBuffers = mock.buffers;
        volumeInfo = { ...mock.volumeInfo, depth: mock.volumeInfo.depth };
        for (let i = 0; i < mock.volumeInfo.depth; i++) {
          slicesMeta.push({
            instanceNumber: i + 1,
            imagePositionPatient: [
              mock.volumeInfo.imagePositionPatient[0],
              mock.volumeInfo.imagePositionPatient[1],
              mock.volumeInfo.imagePositionPatient[2] + i * mock.volumeInfo.sliceThickness,
            ],
          });
        }
        return this.buildVolumeResponse(rawBuffers, volumeInfo, slicesMeta);
      }

      const firstInfo = this.deidentificationService.extractPixelDataInfoFromBuffer(rawBuffers[0]);
      const sanitizedBuffers: Buffer[] = [];

      for (let i = 0; i < rawBuffers.length; i++) {
        const { sanitizedBuffer, pixelDataInfo } =
          this.deidentificationService.streamDeidentify(rawBuffers[i]);
        sanitizedBuffers.push(sanitizedBuffer);
        slicesMeta.push({
          instanceNumber: i + 1,
          imagePositionPatient: pixelDataInfo.imagePositionPatient,
        });
      }

      slicesMeta.sort((a, b) => {
        const az = a.imagePositionPatient[2] ?? 0;
        const bz = b.imagePositionPatient[2] ?? 0;
        return az - bz;
      });

      volumeInfo = {
        ...firstInfo,
        depth: sanitizedBuffers.length,
      };

      return this.buildVolumeResponse(sanitizedBuffers, volumeInfo, slicesMeta);
    } catch (error) {
      this.logger.error(`Failed to build volume: ${error.message}`, error.stack);
      throw new HttpException(error.message, HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private buildVolumeResponse(
    buffers: Buffer[],
    info: PixelDataInfo & { depth: number },
    slices: Array<{ instanceNumber: number; imagePositionPatient: number[] }>,
  ): VolumeResponse {
    const rows = info.rows;
    const cols = info.columns;
    const depth = buffers.length;
    const sliceSize = rows * cols;
    const volume = new Array<number>(sliceSize * depth);

    const sortedBuffers = this.sortBuffersByZ(buffers, slices);

    for (let z = 0; z < depth; z++) {
      const buf = sortedBuffers[z];
      const pixels = this.extractPixelData(buf, info);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const srcIdx = y * cols + x;
          const dstIdx = z * sliceSize + y * cols + x;
          volume[dstIdx] = pixels[srcIdx];
        }
      }
    }

    this.logger.log(
      `Volume built: ${cols}x${rows}x${depth}, total voxels: ${volume.length}`,
    );

    return { volume, info, slices };
  }

  private sortBuffersByZ(
    buffers: Buffer[],
    slices: Array<{ instanceNumber: number; imagePositionPatient: number[] }>,
  ): Buffer[] {
    const indexed = buffers.map((buf, i) => ({
      buf,
      z: slices[i]?.imagePositionPatient[2] ?? i,
    }));
    indexed.sort((a, b) => a.z - b.z);
    return indexed.map((x) => x.buf);
  }

  private extractPixelData(buffer: Buffer, info: PixelDataInfo): Int16Array {
    try {
      const dataSet = (dicomParserModule as any).parseDicom(new Uint8Array(buffer));
      const pixelDataElement = dataSet.elements.x7fe00010;
      if (!pixelDataElement) {
        return new Int16Array(info.rows * info.columns);
      }

      const byteOffset = pixelDataElement.dataOffset;
      const bitsAllocated = info.bitsAllocated;
      const rows = info.rows;
      const cols = info.columns;
      const numPixels = rows * cols;
      const result = new Int16Array(numPixels);

      if (bitsAllocated === 16) {
        const view = new DataView(buffer.buffer, buffer.byteOffset + byteOffset);
        const littleEndian = true;
        for (let i = 0; i < numPixels; i++) {
          let v: number;
          if (info.pixelRepresentation === 1) {
            v = view.getInt16(i * 2, littleEndian);
          } else {
            v = view.getUint16(i * 2, littleEndian);
            if (v > 32767) v = v - 65536;
          }
          const hv = v * info.rescaleSlope + info.rescaleIntercept;
          result[i] = hv;
        }
      } else if (bitsAllocated === 8) {
        for (let i = 0; i < numPixels; i++) {
          const v = buffer.readUInt8(byteOffset + i);
          result[i] = Math.round(v * info.rescaleSlope + info.rescaleIntercept);
        }
      }
      return result;
    } catch (e) {
      this.logger.warn(`Failed to parse pixel data: ${(e as Error).message}`);
      return new Int16Array(info.rows * info.columns);
    }
  }
}

const dicomParserModule = require('dicom-parser');
