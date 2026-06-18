import { Module } from '@nestjs/common';
import { DicomController } from './dicom.controller';
import { PacsService } from './services/pacs.service';
import { DeidentificationService } from './services/deidentification.service';

@Module({
  controllers: [DicomController],
  providers: [PacsService, DeidentificationService],
  exports: [PacsService, DeidentificationService],
})
export class DicomModule {}
