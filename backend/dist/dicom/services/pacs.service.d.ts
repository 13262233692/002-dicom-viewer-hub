import { OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DicomStudy, DicomSeries, DicomInstance } from '../types/dicom.types';
export declare class PacsService implements OnModuleInit {
    private configService;
    private readonly logger;
    private httpClient;
    private baseUrl;
    constructor(configService: ConfigService);
    onModuleInit(): void;
    listStudies(): Promise<DicomStudy[]>;
    listSeries(studyInstanceUID: string): Promise<DicomSeries[]>;
    listInstances(studyInstanceUID: string, seriesInstanceUID: string): Promise<DicomInstance[]>;
    fetchInstanceRaw(studyInstanceUID: string, seriesInstanceUID: string, sopInstanceUID: string): Promise<Buffer>;
    fetchSeriesRaw(studyInstanceUID: string, seriesInstanceUID: string): Promise<Buffer[]>;
    private extractDicomFromMultipart;
    getMockSeriesRaw(): Promise<{
        buffers: Buffer[];
        volumeInfo: any;
    }>;
    private buildMockDicomFile;
    private encodeTag;
}
