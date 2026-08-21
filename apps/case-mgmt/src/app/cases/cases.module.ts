import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CaseEntity } from '../entities/case.entity.js';
import { SubjectEntity } from '../entities/subject.entity.js';
import { envelopeEncryptionProvider } from '../envelope-encryption.provider.js';
import { CasesController } from './cases.controller.js';
import { CasesService } from './cases.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([CaseEntity, SubjectEntity])],
  controllers: [CasesController],
  providers: [CasesService, envelopeEncryptionProvider],
})
export class CasesModule {}
