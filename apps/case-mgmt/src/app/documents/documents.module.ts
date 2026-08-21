import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CaseEntity } from '../entities/case.entity.js';
import { DocumentEntity } from '../entities/document.entity.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { evidenceBucketProvider, minioClientProvider } from './minio-client.provider.js';

@Module({
  imports: [TypeOrmModule.forFeature([CaseEntity, DocumentEntity])],
  controllers: [DocumentsController],
  providers: [DocumentsService, minioClientProvider, evidenceBucketProvider],
})
export class DocumentsModule {}
