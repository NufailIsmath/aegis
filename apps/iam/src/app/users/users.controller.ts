import { Controller, Get } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Roles } from '@org/auth';
import { UserEntity } from '../entities/user.entity.js';

@Controller('users')
export class UsersController {
  constructor(@InjectRepository(UserEntity) private readonly users: Repository<UserEntity>) {}

  @Roles('admin', 'supervisor')
  @Get()
  async list() {
    const users = await this.users.find();
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      agency: u.agency.name,
      role: u.role.name,
      createdAt: u.createdAt,
    }));
  }
}
