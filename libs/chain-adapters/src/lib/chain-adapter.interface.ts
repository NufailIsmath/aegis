import type { AssetRef, Balance, CanonicalTx, ChainFamily, Page } from '@org/canonical-model';

/**
 * The core abstraction behind "100+ chains, one interface" (plan §6). Every
 * chain family (EVM, UTXO, Solana-style account) implements this the same
 * way; adding a new EVM chain later is a `chainId` + RPC endpoint, not a new
 * adapter class.
 */
export interface ChainAdapter {
  readonly chainId: string;
  readonly family: ChainFamily;

  getTransaction(txId: string): Promise<CanonicalTx>;

  /** EVM: must include internal txs via trace API where available; UTXO: decompose inputs/outputs. */
  getAddressActivity(address: string, cursor?: string): Promise<Page<CanonicalTx>>;

  getBalance(address: string, asset?: AssetRef): Promise<Balance[]>;

  explorerUrl(kind: 'tx' | 'address', id: string): string;
}

export class ChainAdapterNotImplementedError extends Error {
  constructor(family: ChainFamily, method: string) {
    super(
      `${family} adapter does not implement ${method} yet - this is a plan §11 Phase 2 item, ` +
        `stubbed here only to prove the ChainAdapter interface is pluggable across families.`,
    );
    this.name = 'ChainAdapterNotImplementedError';
  }
}
