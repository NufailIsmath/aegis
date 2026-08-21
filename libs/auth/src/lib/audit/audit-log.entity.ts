import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * Append-only, hash-chained audit log (plan §7): every row's `entryHash`
 * commits to the previous row's hash, so any retroactive edit or deletion is
 * detectable by re-walking the chain and recomputing hashes.
 */
@Entity('audit_log')
@Index(['createdAt'])
export class AuditLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ nullable: true })
  userId?: string;

  @Column()
  action!: string; // e.g. 'case.create', 'entity.label.update', 'document.access'

  @Column({ nullable: true })
  resourceType?: string;

  @Column({ nullable: true })
  resourceId?: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, unknown>;

  @Column()
  previousHash!: string;

  @Column()
  entryHash!: string;

  @CreateDateColumn()
  createdAt!: Date;
}
