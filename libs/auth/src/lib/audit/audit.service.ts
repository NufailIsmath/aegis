import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { computeEntryHash, GENESIS_HASH } from '@org/crypto';
import { AuditLogEntity } from './audit-log.entity.js';

export interface RecordAuditEntryInput {
  userId?: string;
  action: string;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(AuditLogEntity)
    private readonly repo: Repository<AuditLogEntity>,
  ) {}

  // Read-then-append is not race-safe under concurrent writers; acceptable for
  // MVP single-writer-per-service traffic. Production should serialize this
  // (e.g. `SELECT ... FOR UPDATE` on a chain-tip row) to guarantee ordering.
  async record(input: RecordAuditEntryInput): Promise<AuditLogEntity> {
    const last = await this.repo.findOne({ where: {}, order: { createdAt: 'DESC' } });
    const previousHash = last?.entryHash ?? GENESIS_HASH;
    const createdAt = new Date();

    const entryHash = computeEntryHash({
      previousHash,
      action: input.action,
      userId: input.userId,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      metadata: input.metadata,
      createdAt: createdAt.toISOString(),
    });

    const entry = this.repo.create({
      ...input,
      previousHash,
      entryHash,
      createdAt,
    });
    return this.repo.save(entry);
  }

  async verifyIntegrity(): Promise<{ valid: boolean; brokenAtIndex?: number }> {
    const entries = await this.repo.find({ order: { createdAt: 'ASC' } });
    let expectedPrevious = GENESIS_HASH;
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i];
      if (e.previousHash !== expectedPrevious) return { valid: false, brokenAtIndex: i };
      const recomputed = computeEntryHash({
        previousHash: e.previousHash,
        action: e.action,
        userId: e.userId,
        resourceType: e.resourceType,
        resourceId: e.resourceId,
        metadata: e.metadata,
        createdAt: e.createdAt.toISOString(),
      });
      if (recomputed !== e.entryHash) return { valid: false, brokenAtIndex: i };
      expectedPrevious = e.entryHash;
    }
    return { valid: true };
  }
}
