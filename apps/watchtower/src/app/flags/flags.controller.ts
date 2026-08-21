import { Body, Controller, Get, Post } from '@nestjs/common';
import { RequirePermission } from '@org/auth';
import { CreateFlagDto } from './dto/create-flag.dto.js';
import { FlagsService } from './flags.service.js';

@Controller('flags')
export class FlagsController {
  constructor(private readonly flagsService: FlagsService) {}

  @RequirePermission('entity:flag')
  @Post()
  create(@Body() dto: CreateFlagDto) {
    return this.flagsService.create(dto, 'watchtower-manual');
  }

  @RequirePermission('entity:flag')
  @Get()
  findAll() {
    return this.flagsService.findAll();
  }
}
