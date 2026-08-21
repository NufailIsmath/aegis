import { ChainAdapter } from './chain-adapter.interface.js';

/** Routes a chainId to its adapter instance - the piece that lets chain-data
 * expose one API surface over N configured chains (plan §6). */
/** Thrown for a chainId with no registered adapter - callers map this to a
 * clean 4xx instead of letting it surface as an unhandled 500 (e.g. picking
 * Polygon/Base/BSC in the UI before those adapters are wired up). */
export class ChainNotSupportedError extends Error {
  constructor(readonly chainId: string) {
    super(`No chain adapter registered for chainId "${chainId}"`);
    this.name = 'ChainNotSupportedError';
  }
}

export class ChainAdapterRegistry {
  private readonly adapters = new Map<string, ChainAdapter>();

  register(adapter: ChainAdapter): void {
    this.adapters.set(adapter.chainId, adapter);
  }

  get(chainId: string): ChainAdapter {
    const adapter = this.adapters.get(chainId);
    if (!adapter) throw new ChainNotSupportedError(chainId);
    return adapter;
  }

  list(): ChainAdapter[] {
    return [...this.adapters.values()];
  }
}
