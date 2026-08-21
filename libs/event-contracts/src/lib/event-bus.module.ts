import { DynamicModule, Global, Module, OnModuleDestroy } from '@nestjs/common';
import { NatsEventBus } from './nats-event-bus.js';

export const NATS_EVENT_BUS = 'NATS_EVENT_BUS';

@Global()
@Module({})
export class EventBusModule implements OnModuleDestroy {
  private static bus?: NatsEventBus;

  static async forRootAsync(natsUrl: string): Promise<DynamicModule> {
    const bus = new NatsEventBus();
    await bus.connect(natsUrl);
    EventBusModule.bus = bus;

    return {
      module: EventBusModule,
      providers: [{ provide: NATS_EVENT_BUS, useValue: bus }],
      exports: [NATS_EVENT_BUS],
    };
  }

  async onModuleDestroy(): Promise<void> {
    await EventBusModule.bus?.close();
  }
}
