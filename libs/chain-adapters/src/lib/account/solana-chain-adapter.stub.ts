import type { AssetRef, Balance, CanonicalTx, Page } from '@org/canonical-model';
import { ChainAdapter, ChainAdapterNotImplementedError } from '../chain-adapter.interface.js';

/**
 * Proves the (non-EVM) account family slots into the same ChainAdapter
 * interface as EVM without pretending to ingest real Solana data yet - full
 * getSignaturesForAddress/getTransaction + SPL decoding is plan §11 Phase 2.
 */
export class SolanaChainAdapterStub implements ChainAdapter {
  readonly family = 'account' as const;
  readonly chainId = 'solana:mainnet';

  constructor(private readonly explorerBaseUrl = 'https://explorer.solana.com') {}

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
