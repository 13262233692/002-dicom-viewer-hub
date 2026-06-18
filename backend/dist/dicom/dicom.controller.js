"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var DicomController_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.DicomController = void 0;
const common_1 = require("@nestjs/common");
const pacs_service_1 = require("./services/pacs.service");
const deidentification_service_1 = require("./services/deidentification.service");
let DicomController = DicomController_1 = class DicomController {
    constructor(pacsService, deidentificationService) {
        this.pacsService = pacsService;
        this.deidentificationService = deidentificationService;
        this.logger = new common_1.Logger(DicomController_1.name);
    }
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
        }
        catch (error) {
            throw new common_1.HttpException(error.message, common_1.HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }
    async getSeries(studyUID) {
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
        }
        catch (error) {
            throw new common_1.HttpException(error.message, common_1.HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }
    async getInstances(studyUID, seriesUID) {
        try {
            return await this.pacsService.listInstances(studyUID, seriesUID);
        }
        catch (error) {
            throw new common_1.HttpException(error.message, common_1.HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }
    async getSanitizedInstance(studyUID, seriesUID, instanceUID, res) {
        try {
            this.logger.debug(`Fetching sanitized instance: ${instanceUID}`);
            const rawBuffer = await this.pacsService.fetchInstanceRaw(studyUID, seriesUID, instanceUID);
            const { sanitizedBuffer, pixelDataInfo } = this.deidentificationService.streamDeidentify(rawBuffer);
            res.set({
                'Content-Type': 'application/dicom',
                'Content-Length': sanitizedBuffer.length,
                'X-Pixel-Info': JSON.stringify(pixelDataInfo),
            });
            res.send(sanitizedBuffer);
        }
        catch (error) {
            this.logger.error(`Failed to get instance ${instanceUID}: ${error.message}`);
            throw new common_1.HttpException(error.message, common_1.HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }
    async getVolume(studyUID, seriesUID) {
        try {
            this.logger.log(`Fetching volume for series: ${seriesUID}`);
            let rawBuffers;
            let volumeInfo;
            const slicesMeta = [];
            try {
                rawBuffers = await this.pacsService.fetchSeriesRaw(studyUID, seriesUID);
                if (rawBuffers.length === 0) {
                    throw new Error('No instances fetched');
                }
            }
            catch (pacsError) {
                this.logger.warn(`Failed to fetch from PACS (${pacsError.message}), using mock data`);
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
            const sanitizedBuffers = [];
            for (let i = 0; i < rawBuffers.length; i++) {
                const { sanitizedBuffer, pixelDataInfo } = this.deidentificationService.streamDeidentify(rawBuffers[i]);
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
        }
        catch (error) {
            this.logger.error(`Failed to build volume: ${error.message}`, error.stack);
            throw new common_1.HttpException(error.message, common_1.HttpStatus.INTERNAL_SERVER_ERROR);
        }
    }
    buildVolumeResponse(buffers, info, slices) {
        const rows = info.rows;
        const cols = info.columns;
        const depth = buffers.length;
        const sliceSize = rows * cols;
        const volume = new Array(sliceSize * depth);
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
        this.logger.log(`Volume built: ${cols}x${rows}x${depth}, total voxels: ${volume.length}`);
        return { volume, info, slices };
    }
    sortBuffersByZ(buffers, slices) {
        const indexed = buffers.map((buf, i) => ({
            buf,
            z: slices[i]?.imagePositionPatient[2] ?? i,
        }));
        indexed.sort((a, b) => a.z - b.z);
        return indexed.map((x) => x.buf);
    }
    extractPixelData(buffer, info) {
        try {
            const dataSet = dicomParserModule.parseDicom(new Uint8Array(buffer));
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
                    let v;
                    if (info.pixelRepresentation === 1) {
                        v = view.getInt16(i * 2, littleEndian);
                    }
                    else {
                        v = view.getUint16(i * 2, littleEndian);
                        if (v > 32767)
                            v = v - 65536;
                    }
                    const hv = v * info.rescaleSlope + info.rescaleIntercept;
                    result[i] = hv;
                }
            }
            else if (bitsAllocated === 8) {
                for (let i = 0; i < numPixels; i++) {
                    const v = buffer.readUInt8(byteOffset + i);
                    result[i] = Math.round(v * info.rescaleSlope + info.rescaleIntercept);
                }
            }
            return result;
        }
        catch (e) {
            this.logger.warn(`Failed to parse pixel data: ${e.message}`);
            return new Int16Array(info.rows * info.columns);
        }
    }
};
exports.DicomController = DicomController;
__decorate([
    (0, common_1.Get)('studies'),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], DicomController.prototype, "getStudies", null);
__decorate([
    (0, common_1.Get)('studies/:studyUID/series'),
    __param(0, (0, common_1.Param)('studyUID')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], DicomController.prototype, "getSeries", null);
__decorate([
    (0, common_1.Get)('studies/:studyUID/series/:seriesUID/instances'),
    __param(0, (0, common_1.Param)('studyUID')),
    __param(1, (0, common_1.Param)('seriesUID')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], DicomController.prototype, "getInstances", null);
__decorate([
    (0, common_1.Get)('studies/:studyUID/series/:seriesUID/instances/:instanceUID'),
    __param(0, (0, common_1.Param)('studyUID')),
    __param(1, (0, common_1.Param)('seriesUID')),
    __param(2, (0, common_1.Param)('instanceUID')),
    __param(3, (0, common_1.Res)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, Object]),
    __metadata("design:returntype", Promise)
], DicomController.prototype, "getSanitizedInstance", null);
__decorate([
    (0, common_1.Get)('studies/:studyUID/series/:seriesUID/volume'),
    __param(0, (0, common_1.Param)('studyUID')),
    __param(1, (0, common_1.Param)('seriesUID')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], DicomController.prototype, "getVolume", null);
exports.DicomController = DicomController = DicomController_1 = __decorate([
    (0, common_1.Controller)('api/dicom'),
    __metadata("design:paramtypes", [pacs_service_1.PacsService,
        deidentification_service_1.DeidentificationService])
], DicomController);
const dicomParserModule = require('dicom-parser');
//# sourceMappingURL=dicom.controller.js.map