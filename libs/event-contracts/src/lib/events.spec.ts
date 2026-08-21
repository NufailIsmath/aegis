import { EntityFlaggedSchema, EVENT_SUBJECTS } from './events.js';

describe('event schemas', () => {
  it('validates a well-formed entity.flagged payload', () => {
    const payload = {
      entityId: 'cluster-1',
      addresses: ['0xabc'],
      chainIds: ['eip155:1'],
      typology: 'mixer-laundering' as const,
      confidence: 0.9,
      source: 'watchtower-heuristics',
      flaggedAt: new Date(0).toISOString(),
    };

    expect(EntityFlaggedSchema.parse(payload).entityId).toBe('cluster-1');
    expect(EVENT_SUBJECTS.entityFlagged).toBe('aegis.entity.flagged');
  });

  it('rejects an out-of-range confidence', () => {
    expect(() =>
      EntityFlaggedSchema.parse({
        entityId: 'x',
        addresses: [],
        chainIds: [],
        typology: 'other',
        confidence: 1.5,
        source: 's',
        flaggedAt: new Date(0).toISOString(),
      }),
    ).toThrow();
  });
});
