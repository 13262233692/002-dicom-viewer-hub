import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DicomModule } from './dicom/dicom.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DicomModule,
  ],
})
export class AppModule {}
