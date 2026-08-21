import { Column, Entity, OneToMany, PrimaryGeneratedColumn } from 'typeorm';
import { UserEntity } from './user.entity.js';

@Entity('role')
export class RoleEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  name!: string; // e.g. 'admin', 'supervisor', 'investigator'

  @Column('simple-array', { default: '' })
  permissions!: string[]; // e.g. ['case:write', 'label:edit', 'entity:flag']

  @OneToMany(() => UserEntity, (user) => user.role)
  users!: UserEntity[];
}
