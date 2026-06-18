import { Injectable, Logger } from '@nestjs/common';
import * as dicomParser from 'dicom-parser';
import { isPiiTag } from '../constants/pii-tags';
import { StreamDeidentifyResult, PixelDataInfo } from '../types/dicom.types';

const VR_LENGTH_MAP: Record<string, number> = {
  AE: 0, AS: 0, AT: 4, CS: 0, DA: 0, DS: 0, DT: 0, FL: 4, FD: 8,
  IS: 0, LO: 0, LT: 0, OB: 0, OD: 0, OF: 0, OL: 0, OV: 0,
  OW: 0, PN: 0, SH: 0, SL: 4, SQ: 0, SS: 2, ST: 0, SV: 8,
  TM: 0, UC: 0, UI: 0, UL: 4, UN: 0, UR: 0, US: 2, UT: 0,
  UV: 8,
};

const VR_WITH_RESERVED = new Set(['OB', 'OW', 'OF', 'OL', 'OV', 'SQ', 'UT', 'UN']);

@Injectable()
export class DeidentificationService {
  private readonly logger = new Logger(DeidentificationService.name);

  streamDeidentify(inputBuffer: Buffer): StreamDeidentifyResult {
    const dataSet = dicomParser.parseDicom(new Uint8Array(inputBuffer));
    const pixelDataInfo = this.extractPixelDataInfo(dataSet);

    const parts: Buffer[] = [];
    let offset = 0;

    const preambleEnd = 132;
    if (inputBuffer.length >= preambleEnd) {
      parts.push(inputBuffer.subarray(0, preambleEnd));
      offset = preambleEnd;
    }

    const elements = (dataSet as any).elements;
    const elementList: { tag: string; dataOffset: number; length: number }[] = [];

    for (const tag in elements) {
      if (Object.prototype.hasOwnProperty.call(elements, tag)) {
        elementList.push({
          tag,
          dataOffset: elements[tag].dataOffset,
          length: elements[tag].length,
        });
      }
    }

    elementList.sort((a, b) => a.dataOffset - b.dataOffset);

    for (const elem of elementList) {
      const headerStart = this.findTagHeaderStart(inputBuffer, elem.tag, elem.dataOffset);
      if (headerStart === -1 || headerStart < offset) continue;

      if (headerStart > offset) {
        parts.push(inputBuffer.subarray(offset, headerStart));
      }

      const group = parseInt(elem.tag.substring(1, 5), 16);
      const element = parseInt(elem.tag.substring(5, 9), 16);
      const groupElement = (group << 16) | element;

      if (group === 0x7FE0) {
        const elemSize = (elem.dataOffset + elem.length) - headerStart;
        const endPos = Math.min(elem.dataOffset + elem.length, inputBuffer.length);
        parts.push(inputBuffer.subarray(headerStart, endPos));
        offset = endPos;
        continue;
      }

      if (isPiiTag(group, element)) {
        const sanitizedTag = this.sanitizeTag(inputBuffer, headerStart, elem.tag);
        parts.push(sanitizedTag);
        offset = elem.dataOffset + elem.length;
      } else {
        const endPos = Math.min(elem.dataOffset + elem.length, inputBuffer.length);
        parts.push(inputBuffer.subarray(headerStart, endPos));
        offset = endPos;
      }
    }

    if (offset < inputBuffer.length) {
      parts.push(inputBuffer.subarray(offset));
    }

    const sanitizedBuffer = Buffer.concat(parts);
    this.logger.debug(
      `Deidentification complete. Original: ${inputBuffer.length} bytes, Sanitized: ${sanitizedBuffer.length} bytes`,
    );

    return { sanitizedBuffer, pixelDataInfo };
  }

  extractPixelDataInfoFromBuffer(inputBuffer: Buffer): PixelDataInfo {
    const dataSet = dicomParser.parseDicom(new Uint8Array(inputBuffer));
    return this.extractPixelDataInfo(dataSet);
  }

  private extractPixelDataInfo(dataSet: any): PixelDataInfo {
    const getNumber = (tag: string, defaultVal: number): number => {
      try {
        const v = dataSet.uint16(tag) ?? dataSet.int16(tag) ?? dataSet.uint32(tag) ?? dataSet.int32(tag);
        return v ?? defaultVal;
      } catch {
        return defaultVal;
      }
    };

    const getDouble = (tag: string, defaultVal: number): number => {
      try {
        const v = dataSet.double(tag);
        return v ?? defaultVal;
      } catch {
        return defaultVal;
      }
    };

    const getString = (tag: string, defaultVal: string): string => {
      try {
        const v = dataSet.string(tag);
        return v ?? defaultVal;
      } catch {
        return defaultVal;
      }
    };

    const parseDsArray = (tag: string, defaultVal: number[]): number[] => {
      try {
        const s = dataSet.string(tag);
        if (!s) return defaultVal;
        return s.split('\\').map((n: string) => parseFloat(n.trim())).filter((n: number) => !isNaN(n));
      } catch {
        return defaultVal;
      }
    };

    return {
      rows: getNumber('x00280010', 0),
      columns: getNumber('x00280011', 0),
      bitsAllocated: getNumber('x00280100', 0),
      bitsStored: getNumber('x00280101', 0),
      highBit: getNumber('x00280102', 0),
      pixelRepresentation: getNumber('x00280103', 0),
      samplesPerPixel: getNumber('x00280002', 1),
      photometricInterpretation: getString('x00280004', 'MONOCHROME2'),
      rescaleSlope: getDouble('x00281053', 1),
      rescaleIntercept: getDouble('x00281052', 0),
      windowCenter: parseDsArray('x00281050', [40]),
      windowWidth: parseDsArray('x00281051', [400]),
      pixelSpacing: parseDsArray('x00280030', [1, 1]),
      sliceThickness: getDouble('x00180050', 1),
      imagePositionPatient: parseDsArray('x00200032', [0, 0, 0]),
      imageOrientationPatient: parseDsArray('x00200037', [1, 0, 0, 0, 1, 0]),
    };
  }

  private findTagHeaderStart(buffer: Buffer, tag: string, dataOffset: number): number {
    const group = parseInt(tag.substring(1, 5), 16);
    const element = parseInt(tag.substring(5, 9), 16);

    for (let searchBack = 20; searchBack <= 100; searchBack++) {
      const pos = dataOffset - searchBack;
      if (pos < 0) continue;
      const g = buffer.readUInt16LE(pos);
      const e = buffer.readUInt16LE(pos + 2);
      if (g === group && e === element) {
        return pos;
      }
    }
    return -1;
  }

  private sanitizeTag(buffer: Buffer, headerStart: number, tag: string): Buffer {
    const group = parseInt(tag.substring(1, 5), 16);
    const element = parseInt(tag.substring(5, 9), 16);
    const groupBuf = Buffer.alloc(2);
    groupBuf.writeUInt16LE(group, 0);
    const elemBuf = Buffer.alloc(2);
    elemBuf.writeUInt16LE(element, 0);

    let pos = headerStart + 4;
    if (pos + 2 > buffer.length) return Buffer.concat([groupBuf, elemBuf]);

    const vr = buffer.toString('ascii', pos, pos + 2);
    pos += 2;
    const vrBuf = Buffer.from(vr, 'ascii');

    let hasReserved = false;
    if (VR_WITH_RESERVED.has(vr)) {
      hasReserved = true;
      pos += 2;
    }

    let valueLength: number;
    if (hasReserved) {
      if (pos + 4 > buffer.length) return Buffer.concat([groupBuf, elemBuf, vrBuf]);
      valueLength = buffer.readUInt32LE(pos);
      pos += 4;
    } else {
      if (pos + 2 > buffer.length) return Buffer.concat([groupBuf, elemBuf, vrBuf]);
      valueLength = buffer.readUInt16LE(pos);
      pos += 2;
    }

    if (valueLength === 0xFFFFFFFF || valueLength < 0) {
      return Buffer.concat([groupBuf, elemBuf, vrBuf]);
    }

    let replacement: Buffer;
    const replacementValue = this.getReplacementValue(vr);
    const replacementLen = replacementValue.length;

    if (replacementLen % 2 !== 0) {
      replacement = Buffer.concat([replacementValue, Buffer.from([0x20])]);
    } else {
      replacement = replacementValue;
    }

    if (hasReserved) {
      const reservedBuf = Buffer.alloc(2);
      const lengthBuf = Buffer.alloc(4);
      lengthBuf.writeUInt32LE(replacement.length, 0);
      return Buffer.concat([groupBuf, elemBuf, vrBuf, reservedBuf, lengthBuf, replacement]);
    } else {
      if (replacement.length > 0xFFFF) {
        const reservedBuf = Buffer.alloc(2);
        const lengthBuf = Buffer.alloc(4);
        lengthBuf.writeUInt32LE(replacement.length, 0);
        return Buffer.concat([groupBuf, elemBuf, Buffer.from(vr, 'ascii'), reservedBuf, lengthBuf, replacement]);
      }
      const lengthBuf = Buffer.alloc(2);
      lengthBuf.writeUInt16LE(replacement.length, 0);
      return Buffer.concat([groupBuf, elemBuf, vrBuf, lengthBuf, replacement]);
    }
  }

  private getReplacementValue(vr: string): Buffer {
    switch (vr) {
      case 'DA':
        return Buffer.from('00010101', 'ascii');
      case 'TM':
        return Buffer.from('000000.000000', 'ascii');
      case 'DT':
        return Buffer.from('00010101000000.000000', 'ascii');
      case 'US':
      case 'SS': {
        const buf = Buffer.alloc(2);
        buf.writeUInt16LE(0, 0);
        return buf;
      }
      case 'UL':
      case 'SL': {
        const buf = Buffer.alloc(4);
        buf.writeUInt32LE(0, 0);
        return buf;
      }
      case 'FL': {
        const buf = Buffer.alloc(4);
        buf.writeFloatLE(0, 0);
        return buf;
      }
      case 'FD':
      case 'SV':
      case 'UV': {
        const buf = Buffer.alloc(8);
        buf.writeDoubleLE(0, 0);
        return buf;
      }
      case 'AT': {
        const buf = Buffer.alloc(4);
        buf.writeUInt16LE(0, 0);
        buf.writeUInt16LE(0, 2);
        return buf;
      }
      case 'OB':
      case 'OW':
      case 'OF':
      case 'UN':
      case 'OL':
      case 'OV':
      case 'OD':
      case 'SQ':
        return Buffer.alloc(0);
      case 'UI':
        return Buffer.from('0', 'ascii');
      case 'PN':
        return Buffer.from('Anonymized^Patient', 'ascii');
      default:
        return Buffer.from('Anonymized', 'ascii');
    }
  }
}
