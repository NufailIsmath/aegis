import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { AgencyEntity } from './agency.entity.js';
import { RoleEntity } from './role.entity.js';

@Entity('app_user')
export class UserEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  email!: string;

  @Column()
  passwordHash!: string;

  @ManyToOne(() => AgencyEntity, (agency) => agency.users, { eager: true })
  agency!: AgencyEntity;

  @ManyToOne(() => RoleEntity, (role) => role.users, { eager: true })
  role!: RoleEntity;

  @CreateDateColumn()
  createdAt!: Date;
}
