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
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
var PacsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PacsService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const axios_1 = __importDefault(require("axios"));
let PacsService = PacsService_1 = class PacsService {
    constructor(configService) {
        this.configService = configService;
        this.logger = new common_1.Logger(PacsService_1.name);
    }
    onModuleInit() {
        this.baseUrl = this.configService.get('PACS_BASE_URL', 'http://localhost:8042/dicom-web');
        const username = this.configService.get('PACS_USERNAME', '');
        const password = this.configService.get('PACS_PASSWORD', '');
        this.httpClient = axios_1.default.create({
            baseURL: this.baseUrl,
            timeout: 60000,
            auth: username
                ? {
                    username,
                    password,
                }
                : undefined,
            responseType: 'arraybuffer',
            headers: {
                Accept: 'multipart/related; type=application/dicom',
            },
        });
        this.logger.log(`PACS Service initialized with base URL: ${this.baseUrl}`);
    }
    async listStudies() {
        try {
            const url = `${this.baseUrl}/studies`;
            const response = await axios_1.default.get(url, {
                timeout: 30000,
                headers: { Accept: 'application/json' },
                auth: this.httpClient.defaults.auth,
            });
            const rawStudies = Array.isArray(response.data) ? response.data : [];
            return rawStudies.map((s) => ({
                studyInstanceUID: s['0020000D']?.Value?.[0] || s.StudyInstanceUID || '',
                studyDate: s['00080020']?.Value?.[0] || s.StudyDate || '',
                studyDescription: s['00081030']?.Value?.[0] || s.StudyDescription || '',
                modalities: s['00080061']?.Value || s.ModalitiesInStudy || [],
                numberOfSeries: s['00201206']?.Value?.[0] || s.NumberOfStudyRelatedSeries || 0,
                numberOfInstances: s['00201208']?.Value?.[0] || s.NumberOfStudyRelatedInstances || 0,
            }));
        }
        catch (error) {
            this.logger.warn(`Failed to list studies from PACS: ${error.message}`);
            return [];
        }
    }
    async listSeries(studyInstanceUID) {
        try {
            const url = `${this.baseUrl}/studies/${studyInstanceUID}/series`;
            const response = await axios_1.default.get(url, {
                timeout: 30000,
                headers: { Accept: 'application/json' },
                auth: this.httpClient.defaults.auth,
            });
            const rawSeries = Array.isArray(response.data) ? response.data : [];
            return rawSeries.map((s) => ({
                seriesInstanceUID: s['0020000E']?.Value?.[0] || s.SeriesInstanceUID || '',
                studyInstanceUID: s['0020000D']?.Value?.[0] || s.StudyInstanceUID || studyInstanceUID,
                seriesNumber: s['00200011']?.Value?.[0] || s.SeriesNumber || 0,
                seriesDescription: s['0008103E']?.Value?.[0] || s.SeriesDescription || '',
                modality: s['00080060']?.Value?.[0] || s.Modality || '',
                numberOfInstances: s['00201209']?.Value?.[0] || s.NumberOfSeriesRelatedInstances || 0,
                rows: s['00280010']?.Value?.[0] || s.Rows || 0,
                columns: s['00280011']?.Value?.[0] || s.Columns || 0,
                bitsAllocated: s['00280100']?.Value?.[0] || s.BitsAllocated || 0,
                pixelSpacing: s['00280030']?.Value?.join('\\') || s.PixelSpacing || '',
                sliceThickness: s['00180050']?.Value?.[0] || s.SliceThickness || '',
            }));
        }
        catch (error) {
            this.logger.warn(`Failed to list series for study ${studyInstanceUID}: ${error.message}`);
            return [];
        }
    }
    async listInstances(studyInstanceUID, seriesInstanceUID) {
        try {
            const url = `${this.baseUrl}/studies/${studyInstanceUID}/series/${seriesInstanceUID}/instances`;
            const response = await axios_1.default.get(url, {
                timeout: 30000,
                headers: { Accept: 'application/json' },
                auth: this.httpClient.defaults.auth,
            });
            const rawInstances = Array.isArray(response.data) ? response.data : [];
            return rawInstances.map((s) => ({
                sopInstanceUID: s['00080018']?.Value?.[0] || s.SOPInstanceUID || '',
                seriesInstanceUID: s['0020000E']?.Value?.[0] || s.SeriesInstanceUID || seriesInstanceUID,
                studyInstanceUID: s['0020000D']?.Value?.[0] || s.StudyInstanceUID || studyInstanceUID,
                instanceNumber: s['00200013']?.Value?.[0] || s.InstanceNumber || 0,
            }));
        }
        catch (error) {
            this.logger.warn(`Failed to list instances for study ${studyInstanceUID}, series ${seriesInstanceUID}: ${error.message}`);
            return [];
        }
    }
    async fetchInstanceRaw(studyInstanceUID, seriesInstanceUID, sopInstanceUID) {
        const url = `${this.baseUrl}/studies/${studyInstanceUID}/series/${seriesInstanceUID}/instances/${sopInstanceUID}`;
        this.logger.debug(`Fetching DICOM instance: ${url}`);
        try {
            const response = await this.httpClient.get(url, {
                responseType: 'arraybuffer',
            });
            const contentType = String(response.headers['content-type'] || '');
            if (contentType.includes('multipart/related')) {
                return this.extractDicomFromMultipart(Buffer.from(response.data), contentType);
            }
            return Buffer.from(response.data);
        }
        catch (error) {
            this.logger.error(`Failed to fetch instance ${sopInstanceUID}: ${error.message}`);
            throw error;
        }
    }
    async fetchSeriesRaw(studyInstanceUID, seriesInstanceUID) {
        const instances = await this.listInstances(studyInstanceUID, seriesInstanceUID);
        const buffers = [];
        for (const inst of instances) {
            try {
                const buf = await this.fetchInstanceRaw(studyInstanceUID, seriesInstanceUID, inst.sopInstanceUID);
                buffers.push(buf);
            }
            catch (e) {
                this.logger.warn(`Skipping instance ${inst.sopInstanceUID}: ${e.message}`);
            }
        }
        return buffers;
    }
    extractDicomFromMultipart(buffer, contentType) {
        const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/i);
        if (!boundaryMatch) {
            return buffer;
        }
        const boundary = Buffer.from('--' + (boundaryMatch[1] || boundaryMatch[2]).trim());
        let idx = buffer.indexOf(boundary);
        if (idx === -1)
            return buffer;
        idx = buffer.indexOf(boundary, idx + boundary.length);
        if (idx === -1)
            return buffer;
        const startSearch = idx + boundary.length;
        const headerEnd = buffer.indexOf('\r\n\r\n', startSearch);
        if (headerEnd === -1)
            return buffer;
        const dicomStart = headerEnd + 4;
        const nextBoundary = buffer.indexOf(boundary, dicomStart);
        const dicomEnd = nextBoundary !== -1 ? nextBoundary - 4 : buffer.length;
        return buffer.subarray(dicomStart, dicomEnd);
    }
    async getMockSeriesRaw() {
        const numSlices = 64;
        const width = 256;
        const height = 256;
        const pixelDataByteSize = width * height * 2;
        const buffers = [];
        for (let i = 0; i < numSlices; i++) {
            const pixelData = Buffer.alloc(pixelDataByteSize);
            const view = new Uint16Array(pixelData.buffer, pixelData.byteOffset, pixelData.length / 2);
            for (let y = 0; y < height; y++) {
                for (let x = 0; x < width; x++) {
                    const idx = y * width + x;
                    const cx = width / 2;
                    const cy = height / 2;
                    const cz = numSlices / 2;
                    const dx = x - cx;
                    const dy = y - cy;
                    const dz = i - cz;
                    const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
                    let val = 0;
                    const sphereOuter = 80;
                    const sphereInner = 60;
                    const cubeOuter = 70;
                    if (dist < sphereInner) {
                        val = 1000 + Math.floor(Math.random() * 100);
                    }
                    else if (dist < sphereOuter) {
                        val = 200 + Math.floor(Math.random() * 50);
                    }
                    else if (Math.abs(dx) < cubeOuter &&
                        Math.abs(dy) < cubeOuter &&
                        Math.abs(dz) < cubeOuter) {
                        val = 300 + Math.floor(Math.random() * 80);
                    }
                    else {
                        val = Math.floor(Math.random() * 30);
                    }
                    view[idx] = Math.max(0, Math.min(4095, val));
                }
            }
            const dicom = this.buildMockDicomFile(pixelData, width, height, i, numSlices);
            buffers.push(dicom);
        }
        return {
            buffers,
            volumeInfo: {
                rows: height,
                columns: width,
                depth: numSlices,
                pixelSpacing: [1.0, 1.0],
                sliceThickness: 1.0,
                bitsAllocated: 16,
                bitsStored: 12,
                highBit: 11,
                pixelRepresentation: 0,
                samplesPerPixel: 1,
                photometricInterpretation: 'MONOCHROME2',
                rescaleSlope: 1,
                rescaleIntercept: 0,
                windowCenter: [500, 1500],
                windowWidth: [2000, 3000],
                imagePositionPatient: [-128, -128, -32],
                imageOrientationPatient: [1, 0, 0, 0, 1, 0],
            },
        };
    }
    buildMockDicomFile(pixelData, width, height, sliceIndex, numSlices) {
        const preamble = Buffer.alloc(132);
        preamble.write('DICM', 128, 4, 'ascii');
        const tags = [
            { group: 0x0002, element: 0x0000, vr: 'UL', value: 0 },
            { group: 0x0002, element: 0x0001, vr: 'OB', value: Buffer.from([0x00, 0x01]) },
            { group: 0x0002, element: 0x0002, vr: 'UI', value: '1.2.840.10008.5.1.4.1.1.2' },
            { group: 0x0002, element: 0x0003, vr: 'UI', value: `1.2.826.0.1.9999.MOCK.${sliceIndex}` },
            { group: 0x0002, element: 0x0010, vr: 'UI', value: '1.2.840.10008.1.2.1' },
            { group: 0x0008, element: 0x0016, vr: 'UI', value: '1.2.840.10008.5.1.4.1.1.2' },
            { group: 0x0008, element: 0x0018, vr: 'UI', value: `1.2.826.0.1.9999.INSTANCE.${sliceIndex}` },
            { group: 0x0008, element: 0x0020, vr: 'DA', value: '20240101' },
            { group: 0x0008, element: 0x0030, vr: 'TM', value: '000000' },
            { group: 0x0008, element: 0x0050, vr: 'SH', value: 'MOCK_ACCESSION' },
            { group: 0x0008, element: 0x0060, vr: 'CS', value: 'CT' },
            { group: 0x0008, element: 0x0070, vr: 'LO', value: 'MOCK_MANUFACTURER' },
            { group: 0x0010, element: 0x0010, vr: 'PN', value: 'MOCK^PATIENT' },
            { group: 0x0010, element: 0x0020, vr: 'LO', value: 'MOCK_PATIENT_ID' },
            { group: 0x0010, element: 0x0030, vr: 'DA', value: '19000101' },
            { group: 0x0010, element: 0x0040, vr: 'CS', value: 'M' },
            { group: 0x0018, element: 0x0050, vr: 'DS', value: '1.0' },
            { group: 0x0020, element: 0x000D, vr: 'UI', value: '1.2.826.0.1.9999.STUDY.1' },
            { group: 0x0020, element: 0x000E, vr: 'UI', value: '1.2.826.0.1.9999.SERIES.1' },
            { group: 0x0020, element: 0x0011, vr: 'IS', value: 1 },
            { group: 0x0020, element: 0x0013, vr: 'IS', value: sliceIndex + 1 },
            { group: 0x0020, element: 0x0032, vr: 'DS', value: '-128.0\\-128.0\\' + (sliceIndex - numSlices / 2).toFixed(1) },
            { group: 0x0020, element: 0x0037, vr: 'DS', value: '1.0\\0.0\\0.0\\0.0\\1.0\\0.0' },
            { group: 0x0028, element: 0x0002, vr: 'US', value: 1 },
            { group: 0x0028, element: 0x0004, vr: 'CS', value: 'MONOCHROME2' },
            { group: 0x0028, element: 0x0006, vr: 'US', value: 0 },
            { group: 0x0028, element: 0x0010, vr: 'US', value: height },
            { group: 0x0028, element: 0x0011, vr: 'US', value: width },
            { group: 0x0028, element: 0x0030, vr: 'DS', value: '1.0\\1.0' },
            { group: 0x0028, element: 0x0100, vr: 'US', value: 16 },
            { group: 0x0028, element: 0x0101, vr: 'US', value: 12 },
            { group: 0x0028, element: 0x0102, vr: 'US', value: 11 },
            { group: 0x0028, element: 0x0103, vr: 'US', value: 0 },
            { group: 0x0028, element: 0x1050, vr: 'DS', value: '500\\1500' },
            { group: 0x0028, element: 0x1051, vr: 'DS', value: '2000\\3000' },
            { group: 0x0028, element: 0x1052, vr: 'DS', value: '0' },
            { group: 0x0028, element: 0x1053, vr: 'DS', value: '1' },
            { group: 0x7FE0, element: 0x0010, vr: 'OW', value: pixelData },
        ];
        const tagBuffers = [];
        for (const tag of tags) {
            tagBuffers.push(this.encodeTag(tag.group, tag.element, tag.vr, tag.value));
        }
        const metaInfoStart = preamble.length + 8;
        let metaInfoLength = 0;
        const group2Start = 0;
        const group2End = 0;
        for (let i = 0; i < tagBuffers.length; i++) {
            if (tags[i].group === 0x0002) {
                if (tags[i].element === 0x0000)
                    continue;
                metaInfoLength += tagBuffers[i].length;
            }
        }
        const fileMetaGroupLength = this.encodeTag(0x0002, 0x0000, 'UL', metaInfoLength);
        const result = [preamble, fileMetaGroupLength];
        for (let i = 1; i < tagBuffers.length; i++) {
            if (tags[i].group === 0x0002 && tags[i].element === 0x0000)
                continue;
            result.push(tagBuffers[i]);
        }
        return Buffer.concat(result);
    }
    encodeTag(group, element, vr, value) {
        const groupBuf = Buffer.alloc(2);
        groupBuf.writeUInt16LE(group, 0);
        const elemBuf = Buffer.alloc(2);
        elemBuf.writeUInt16LE(element, 0);
        let valueBuf;
        if (Buffer.isBuffer(value)) {
            valueBuf = value;
        }
        else if (typeof value === 'number') {
            if (vr === 'US' || vr === 'SS') {
                valueBuf = Buffer.alloc(2);
                if (vr === 'US')
                    valueBuf.writeUInt16LE(value, 0);
                else
                    valueBuf.writeInt16LE(value, 0);
            }
            else if (vr === 'UL' || vr === 'SL') {
                valueBuf = Buffer.alloc(4);
                if (vr === 'UL')
                    valueBuf.writeUInt32LE(value, 0);
                else
                    valueBuf.writeInt32LE(value, 0);
            }
            else {
                const str = String(value);
                valueBuf = Buffer.from(str, 'ascii');
            }
        }
        else {
            valueBuf = Buffer.from(String(value), 'ascii');
        }
        if (valueBuf.length % 2 !== 0) {
            const padded = Buffer.alloc(valueBuf.length + 1);
            valueBuf.copy(padded, 0);
            valueBuf = padded;
        }
        const vrBuf = Buffer.from(vr, 'ascii');
        if (vr === 'OB' || vr === 'OW' || vr === 'OF' || vr === 'SQ' || vr === 'UT' || vr === 'UN') {
            const reserved = Buffer.alloc(2);
            const lengthBuf = Buffer.alloc(4);
            lengthBuf.writeUInt32LE(valueBuf.length, 0);
            return Buffer.concat([groupBuf, elemBuf, vrBuf, reserved, lengthBuf, valueBuf]);
        }
        else {
            const lengthBuf = Buffer.alloc(2);
            lengthBuf.writeUInt16LE(valueBuf.length, 0);
            return Buffer.concat([groupBuf, elemBuf, vrBuf, lengthBuf, valueBuf]);
        }
    }
};
exports.PacsService = PacsService;
exports.PacsService = PacsService = PacsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [config_1.ConfigService])
], PacsService);
//# sourceMappingURL=pacs.service.js.map