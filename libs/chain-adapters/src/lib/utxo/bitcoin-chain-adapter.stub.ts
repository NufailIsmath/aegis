import type { AssetRef, Balance, CanonicalTx, Page } from '@org/canonical-model';
import { ChainAdapter, ChainAdapterNotImplementedError } from '../chain-adapter.interface.js';

/**
 * Proves the UTXO family slots into the same ChainAdapter interface as EVM
 * without pretending to ingest real Bitcoin data yet - full input/output
 * decomposition + Bitcoin Core/Fulcrum wiring is plan §11 Phase 2.
 */
export class BitcoinChainAdapterStub implements ChainAdapter {
  readonly family = 'utxo' as const;
  readonly chainId = 'bip122:000000000019d6689c085ae165831e93';

  constructor(private readonly explorerBaseUrl = 'https://mempool.space') {}

  async getTransaction(_txId: string): Promise<CanonicalTx> {
    throw new ChainAdapterNotImplementedError(this.family, 'getTransaction');
  }

  async getAddressActivity(_address: string, _cursor?: string): Promise<Page<CanonicalTx>> {
    throw new ChainAdapterNotImplementedError(this.family, 'getAddressActivity');
  }

  async getBalance(_address: string, _asset?: AssetRef): Promise<Balance[]> {
    throw new ChainAdapterNotImplementedError(this.family, 'getBalance');
  }

  explorerUrl(kind: 'tx' | 'address', id: string): string {
    const segment = kind === 'tx' ? 'tx' : 'address';
    return `${this.explorerBaseUrl}/${segment}/${id}`;
  }
}
