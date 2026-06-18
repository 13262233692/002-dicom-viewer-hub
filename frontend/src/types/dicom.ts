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

export interface VolumeInfo extends PixelDataInfo {
  depth: number;
}

export interface SliceMeta {
  instanceNumber: number;
  imagePositionPatient: number[];
}

export interface VolumeResponse {
  volume: number[];
  info: VolumeInfo;
  slices: SliceMeta[];
}

export interface Study {
  studyInstanceUID: string;
  studyDate?: string;
  studyDescription?: string;
  modalities?: string[];
  numberOfSeries?: number;
  numberOfInstances?: number;
}

export interface Series {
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

export type MprPlane = 'axial' | 'sagittal' | 'coronal';
