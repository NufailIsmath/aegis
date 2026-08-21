import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuthenticatedUser } from '@org/auth';
import { EnvelopeEncryption } from '@org/crypto';
import { CaseEntity } from '../entities/case.entity.js';
import { SubjectEntity } from '../entities/subject.entity.js';
import { ENVELOPE_ENCRYPTION } from '../envelope-encryption.provider.js';
import { CreateCaseDto } from './dto/create-case.dto.js';
import { CreateSubjectDto } from './dto/create-subject.dto.js';
import { UpdateSubjectDto } from './dto/update-subject.dto.js';

@Injectable()
export class CasesService {
  constructor(
    @InjectRepository(CaseEntity) private readonly cases: Repository<CaseEntity>,
    @InjectRepository(SubjectEntity) private readonly subjects: Repository<SubjectEntity>,
    @Inject(ENVELOPE_ENCRYPTION) private readonly envelope: EnvelopeEncryption,
  ) {}

  create(dto: CreateCaseDto, user: AuthenticatedUser) {
    return this.cases.save(
      this.cases.create({ ...dto, agencyId: user.agencyId, createdBy: user.userId }),
    );
  }

  findAllForAgency(agencyId: string) {
    return this.cases.find({ where: { agencyId }, order: { createdAt: 'DESC' } });
  }

  async findOne(id: string): Promise<CaseEntity> {
    const found = await this.cases.findOne({
      where: { id },
      relations: ['subjects', 'documents'],
    });
    if (!found) throw new NotFoundException(`Case ${id} not found`);
    return this.decorateSubjectsWithNotes(found);
  }

  async addSubject(caseId: string, dto: CreateSubjectDto): Promise<SubjectEntity> {
    const investigationCase = await this.findOne(caseId);
    return this.subjects.save(this.subjects.create({ ...dto, investigationCase }));
  }

  async updateSubject(
    caseId: string,
    subjectId: string,
    dto: UpdateSubjectDto,
  ): Promise<SubjectEntity> {
    const subject = await this.subjects.findOne({
      where: { id: subjectId },
      relations: ['investigationCase'],
    });
    if (!subject || subject.investigationCase.id !== caseId) {
      throw new NotFoundException(`Subject ${subjectId} not found in case ${caseId}`);
    }

    if (dto.label !== undefined) subject.label = dto.label;
    if (dto.notes !== undefined) {
      subject.encryptedNotes = JSON.stringify(this.envelope.encrypt(dto.notes, caseId));
    }

    return this.subjects.save(subject);
  }

  /** Notes are stored encrypted at rest but the API returns them decrypted -
   * decryption happens only in-memory, on read, scoped to this request. */
  private decorateSubjectsWithNotes(investigationCase: CaseEntity): CaseEntity {
    investigationCase.subjects = investigationCase.subjects.map((subject) => {
      if (subject.encryptedNotes) {
        const decrypted = this.envelope.decrypt(JSON.parse(subject.encryptedNotes));
        return { ...subject, notes: decrypted } as SubjectEntity & { notes: string };
      }
      return subject;
    });
    return investigationCase;
  }
}
