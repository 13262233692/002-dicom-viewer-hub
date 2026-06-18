export interface DicomStudy {
    studyInstanceUID: string;
    studyDate?: string;
    studyDescription?: string;
    modalities?: string[];
    numberOfSeries?: number;
    numberOfInstances?: number;
}
export interface DicomSeries {
    seriesInstanceUID: string;
    studyInstanceUID: string;
    seriesNumber?: number;
    seriesDescription?: string;
    modality?: string;
    numberOfInstances?: number;
    rows?: number;
    columns?: number;
    bitsAllocated?: number;
    pixelSpacing?: string;
    sliceThickness?: string;
}
export interface DicomInstance {
    sopInstanceUID: string;
    seriesInstanceUID: string;
    studyInstanceUID: string;
    instanceNumber?: number;
}
export interface PixelDataInfo {
    rows: number;
    columns: number;
    bitsAllocated: number;
    bitsStored: number;
    highBit: number;
    pixelRepresentation: number;
    samplesPerPixel: number;
    photometricInterpretation: string;
    rescaleSlope: number;
    rescaleIntercept: number;
    windowCenter: number[];
    windowWidth: number[];
    pixelSpacing: number[];
    sliceThickness: number;
    imagePositionPatient: number[];
    imageOrientationPatient: number[];
}
export interface DeidentificationOptions {
    keepTags?: string[];
}
export interface StreamDeidentifyResult {
    sanitizedBuffer: Buffer;
    pixelDataInfo: PixelDataInfo;
}
