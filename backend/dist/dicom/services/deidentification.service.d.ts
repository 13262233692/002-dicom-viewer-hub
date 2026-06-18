import { StreamDeidentifyResult, PixelDataInfo } from '../types/dicom.types';
export declare class DeidentificationService {
    private readonly logger;
    streamDeidentify(inputBuffer: Buffer): StreamDeidentifyResult;
    extractPixelDataInfoFromBuffer(inputBuffer: Buffer): PixelDataInfo;
    private extractPixelDataInfo;
    private findTagHeaderStart;
    private sanitizeTag;
    private getReplacementValue;
}
