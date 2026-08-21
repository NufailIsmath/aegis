import type { CanonicalTx } from './canonical-model.js';

describe('canonical-model', () => {
  it('shapes a CanonicalTx as expected', () => {
    const tx: CanonicalTx = {
      chainId: 'eip155:1',
      txHash: '0xabc',
      blockNumber: 1,
      timestamp: new Date(0).toISOString(),
      from: '0xfrom',
      to: '0xto',
      transfers: [],
      status: 'success',
    };

    expect(tx.status).toBe('success');
  });
});
