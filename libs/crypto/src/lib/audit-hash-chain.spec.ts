import { computeEntryHash, GENESIS_HASH, verifyChain } from './audit-hash-chain.js';

describe('audit hash chain', () => {
  it('detects a tampered entry', () => {
    const e1 = {
      previousHash: GENESIS_HASH,
      action: 'case.create',
      createdAt: new Date(0).toISOString(),
    };
    const h1 = computeEntryHash(e1);
    const e2 = {
      previousHash: h1,
      action: 'entity.label.update',
      createdAt: new Date(1000).toISOString(),
    };
    const h2 = computeEntryHash(e2);

    const chain = [
      { ...e1, entryHash: h1 },
      { ...e2, entryHash: h2 },
    ];
    expect(verifyChain(chain).valid).toBe(true);

    const tampered = [
      { ...e1, entryHash: h1, action: 'case.delete' },
      { ...e2, entryHash: h2 },
    ];
    expect(verifyChain(tampered).valid).toBe(false);
  });
});
