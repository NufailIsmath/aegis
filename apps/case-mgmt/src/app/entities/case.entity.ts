import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { SubjectEntity } from './subject.entity.js';
import { DocumentEntity } from './document.entity.js';

export type CaseStatus = 'open' | 'closed' | 'archived';

@Entity('investigation_case')
export class CaseEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column()
  title!: string;

  @Column({ nullable: true })
  description?: string;

  @Column({ default: 'open' })
  status!: CaseStatus;

  @Column()
  agencyId!: string;

  @Column()
  createdBy!: string;

  @OneToMany(() => SubjectEntity, (subject) => subject.investigationCase)
  subjects!: SubjectEntity[];

  @OneToMany(() => DocumentEntity, (doc) => doc.investigationCase)
  documents!: DocumentEntity[];

  @CreateDateColumn()
  createdAt!: Date;
}
