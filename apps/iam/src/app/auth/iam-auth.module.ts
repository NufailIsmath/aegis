import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgencyEntity } from '../entities/agency.entity.js';
import { RoleEntity } from '../entities/role.entity.js';
import { UserEntity } from '../entities/user.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([UserEntity, AgencyEntity, RoleEntity])],
  controllers: [AuthController],
  providers: [AuthService],
})
export class IamAuthModule {}
