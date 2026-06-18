import { Response } from 'express';
import { PacsService } from './services/pacs.service';
import { DeidentificationService } from './services/deidentification.service';
import { PixelDataInfo } from './types/dicom.types';
interface VolumeResponse {
    volume: number[];
    info: PixelDataInfo & {
        depth: number;
    };
    slices: Array<{
        instanceNumber: number;
        imagePositionPatient: number[];
    }>;
}
export declare class DicomController {
    private readonly pacsService;
    private readonly deidentificationService;
    private readonly logger;
    constructor(pacsService: PacsService, deidentificationService: DeidentificationService);
    getStudies(): Promise<import("./types/dicom.types").DicomStudy[]>;
    getSeries(studyUID: string): Promise<import("./types/dicom.types").DicomSeries[]>;
    getInstances(studyUID: string, seriesUID: string): Promise<import("./types/dicom.types").DicomInstance[]>;
    getSanitizedInstance(studyUID: string, seriesUID: string, instanceUID: string, res: Response): Promise<void>;
    getVolume(studyUID: string, seriesUID: string): Promise<VolumeResponse>;
    private buildVolumeResponse;
    private sortBuffersByZ;
    private extractPixelData;
}
export {};
