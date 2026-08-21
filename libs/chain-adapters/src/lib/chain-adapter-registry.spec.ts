import { ChainAdapterRegistry } from './chain-adapter-registry.js';
import { BitcoinChainAdapterStub } from './utxo/bitcoin-chain-adapter.stub.js';
import { SolanaChainAdapterStub } from './account/solana-chain-adapter.stub.js';

describe('ChainAdapterRegistry', () => {
  it('routes lookups by chainId', () => {
    const registry = new ChainAdapterRegistry();
    const btc = new BitcoinChainAdapterStub();
    registry.register(btc);

    expect(registry.get(btc.chainId)).toBe(btc);
    expect(() => registry.get('unknown:chain')).toThrow();
  });

  it('lists every registered adapter', () => {
    const registry = new ChainAdapterRegistry();
    registry.register(new BitcoinChainAdapterStub());
    registry.register(new SolanaChainAdapterStub());
    expect(registry.list()).toHaveLength(2);
  });
});

describe('stub adapters', () => {
  it('throw NotImplemented for ingestion methods but still resolve explorer links', async () => {
    const btc = new BitcoinChainAdapterStub();
    await expect(btc.getTransaction('abc')).rejects.toThrow();
    expect(btc.explorerUrl('tx', 'abc')).toContain('abc');

    const sol = new SolanaChainAdapterStub();
    await expect(sol.getBalance('abc')).rejects.toThrow();
    expect(sol.explorerUrl('address', 'abc')).toContain('abc');
  });
});
