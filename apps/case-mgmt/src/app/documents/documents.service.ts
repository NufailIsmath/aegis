import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'node:crypto';
import { Client as MinioClient } from 'minio';
import { CaseEntity } from '../entities/case.entity.js';
import { DocumentEntity } from '../entities/document.entity.js';
import { EVIDENCE_BUCKET, MINIO_CLIENT } from './minio-client.provider.js';

export interface UploadedFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(CaseEntity) private readonly cases: Repository<CaseEntity>,
    @InjectRepository(DocumentEntity) private readonly documents: Repository<DocumentEntity>,
    @Inject(MINIO_CLIENT) private readonly minio: MinioClient,
    @Inject(EVIDENCE_BUCKET) private readonly bucket: string,
  ) {}

  async upload(caseId: string, file: UploadedFile, uploadedBy: string): Promise<DocumentEntity> {
    const investigationCase = await this.cases.findOne({ where: { id: caseId } });
    if (!investigationCase) throw new NotFoundException(`Case ${caseId} not found`);

    const objectKey = `${caseId}/${randomUUID()}-${file.originalname}`;
    await this.minio.putObject(this.bucket, objectKey, file.buffer, file.size, {
      'Content-Type': file.mimetype,
    });

    return this.documents.save(
      this.documents.create({
        investigationCase,
        filename: file.originalname,
        objectKey,
        contentType: file.mimetype,
        sizeBytes: file.size,
        uploadedBy,
      }),
    );
  }

  async getDownloadUrl(documentId: string): Promise<{ filename: string; url: string }> {
    const doc = await this.documents.findOne({ where: { id: documentId } });
    if (!doc) throw new NotFoundException(`Document ${documentId} not found`);

    const url = await this.minio.presignedGetObject(this.bucket, doc.objectKey, 60 * 10);
    return { filename: doc.filename, url };
  }
}
