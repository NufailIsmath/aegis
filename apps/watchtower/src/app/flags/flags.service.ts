import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { EVENT_SUBJECTS, NATS_EVENT_BUS, NatsEventBus } from '@org/event-contracts';
import { FlagEntity } from '../entities/flag.entity.js';
import { CreateFlagDto } from './dto/create-flag.dto.js';

@Injectable()
export class FlagsService {
  constructor(
    @InjectRepository(FlagEntity) private readonly flags: Repository<FlagEntity>,
    @Inject(NATS_EVENT_BUS) private readonly eventBus: NatsEventBus,
  ) {}

  async create(dto: CreateFlagDto, source: string): Promise<FlagEntity> {
    const flag = await this.flags.save(
      this.flags.create({ ...dto, source, evidenceRefs: dto.evidenceRefs ?? [] }),
    );

    // This is the event that ties Watchtower to Pathfinder (plan §9): a scam
    // wallet identified here immediately taints every open investigation
    // touching it, without either service polling the other.
    await this.eventBus.publish(EVENT_SUBJECTS.entityFlagged, {
      entityId: flag.id,
      addresses: flag.addresses,
      chainIds: flag.chainIds,
      typology: flag.typology as never,
      confidence: flag.confidence,
      source: flag.source,
      evidenceRefs: flag.evidenceRefs,
      flaggedAt: flag.flaggedAt.toISOString(),
    });

    return flag;
  }

  findAll(): Promise<FlagEntity[]> {
    return this.flags.find({ order: { flaggedAt: 'DESC' } });
  }
}
