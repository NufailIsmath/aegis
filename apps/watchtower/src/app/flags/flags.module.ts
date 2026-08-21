import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FlagEntity } from '../entities/flag.entity.js';
import { FlagsController } from './flags.controller.js';
import { FlagsService } from './flags.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([FlagEntity])],
  controllers: [FlagsController],
  providers: [FlagsService],
})
export class FlagsModule {}
