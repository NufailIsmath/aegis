import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';
import { CaseEntity } from './case.entity.js';

/**
 * A wallet/entity being tracked inside a case - where in-workspace
 * annotations, labels, and historical metadata live (plan A1/A5).
 */
@Entity('case_subject')
export class SubjectEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => CaseEntity, (c) => c.subjects, { onDelete: 'CASCADE' })
  investigationCase!: CaseEntity;

  @Column()
  chainId!: string;

  @Column()
  address!: string;

  @Column({ nullable: true })
  label?: string;

  /** Envelope-encrypted (plan §7) - JSON-stringified EncryptedPayload from @org/crypto. */
  @Column({ type: 'text', nullable: true })
  encryptedNotes?: string;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: Record<string, unknown>;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
