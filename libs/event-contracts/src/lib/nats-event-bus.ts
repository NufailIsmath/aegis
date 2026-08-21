import { connect, JSONCodec, NatsConnection, Subscription } from 'nats';
import { EVENT_SCHEMAS, EventPayloadMap, EventSubject } from './events.js';

const STREAM_NAME = 'AEGIS_EVENTS';
const STREAM_SUBJECTS = ['aegis.>'];

/**
 * Thin wrapper every service uses to talk to the event bus, so subject names
 * and payload validation live in one place instead of being re-implemented
 * per service. Publishes go through JetStream for durability; consumption
 * uses a plain core subscription per service instance (sufficient for this
 * MVP - a durable pull-consumer per service is the natural upgrade when
 * at-least-once redelivery across restarts matters).
 */
export class NatsEventBus {
  private connection?: NatsConnection;
  private readonly codec = JSONCodec();
  private readonly subscriptions: Subscription[] = [];

  async connect(natsUrl: string): Promise<void> {
    this.connection = await connect({ servers: natsUrl });
    const jsm = await this.connection.jetstreamManager();
    try {
      await jsm.streams.info(STREAM_NAME);
    } catch {
      await jsm.streams.add({ name: STREAM_NAME, subjects: STREAM_SUBJECTS });
    }
  }

  async publish<S extends EventSubject>(subject: S, payload: EventPayloadMap[S]): Promise<void> {
    if (!this.connection) throw new Error('NatsEventBus.connect() must be called first');
    const schema = EVENT_SCHEMAS[subject];
    const validated = schema.parse(payload);
    const js = this.connection.jetstream();
    await js.publish(subject, this.codec.encode(validated));
  }

  subscribe<S extends EventSubject>(
    subject: S,
    handler: (payload: EventPayloadMap[S]) => void | Promise<void>,
  ): void {
    if (!this.connection) throw new Error('NatsEventBus.connect() must be called first');
    const sub = this.connection.subscribe(subject);
    this.subscriptions.push(sub);
    (async () => {
      for await (const msg of sub) {
        const schema = EVENT_SCHEMAS[subject];
        const decoded = schema.parse(this.codec.decode(msg.data));
        await handler(decoded as EventPayloadMap[S]);
      }
    })();
  }

  async close(): Promise<void> {
    for (const sub of this.subscriptions) sub.unsubscribe();
    await this.connection?.drain();
  }
}
