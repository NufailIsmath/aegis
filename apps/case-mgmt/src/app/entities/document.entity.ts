import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { CaseEntity } from './case.entity.js';

/** Subpoenas/court orders/evidence attached to a case (plan A1), stored in
 * MinIO with only the metadata kept relationally. */
@Entity('case_document')
export class DocumentEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => CaseEntity, (c) => c.documents, { onDelete: 'CASCADE' })
  investigationCase!: CaseEntity;

  @Column()
  filename!: string;

  @Column()
  objectKey!: string; // MinIO object key

  @Column()
  contentType!: string;

  @Column({ type: 'bigint' })
  sizeBytes!: number;

  @Column()
  uploadedBy!: string;

  @CreateDateColumn()
  uploadedAt!: Date;
}
