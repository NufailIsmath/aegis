import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BitcoinChainAdapterStub,
  ChainAdapterRegistry,
  EvmChainAdapter,
  SolanaChainAdapterStub,
} from '@org/chain-adapters';

export const CHAIN_ADAPTER_REGISTRY = 'CHAIN_ADAPTER_REGISTRY';

/** Alchemy's per-chain subdomain, keyed by numeric chainId - chains missing
 * here (e.g. BSC, which Alchemy doesn't support) just use the public RPC. */
const ALCHEMY_SUBDOMAINS: Record<number, string> = {
  1: 'eth-mainnet',
  137: 'polygon-mainnet',
  8453: 'base-mainnet',
};

function alchemyRpcUrl(numericChainId: number, apiKey: string): string | undefined {
  const subdomain = ALCHEMY_SUBDOMAINS[numericChainId];
  return subdomain ? `https://${subdomain}.g.alchemy.com/v2/${apiKey}` : undefined;
}

export const chainAdapterRegistryProvider: Provider = {
  provide: CHAIN_ADAPTER_REGISTRY,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const registry = new ChainAdapterRegistry();

    const numericChainId = Number(config.get('EVM_CHAIN_ID', '1'));
    const publicRpcUrl = config.get('EVM_RPC_URL', 'https://cloudflare-eth.com')!;
    const alchemyKey = config.get<string>('ALCHEMY_API_KEY');
    const alchemyUrl = alchemyKey ? alchemyRpcUrl(numericChainId, alchemyKey) : undefined;

    registry.register(
      new EvmChainAdapter({
        chainId: `eip155:${numericChainId}`,
        numericChainId,
        // Prefer Alchemy (higher, metered rate limit) when a key is
        // configured and it supports this chain; the public endpoint is
        // always kept as the fallback transport, not just for chains
        // without an Alchemy key - see EvmChainAdapter's rate-limit note.
        rpcUrl: alchemyUrl ?? publicRpcUrl,
        fallbackRpcUrl: alchemyUrl ? publicRpcUrl : undefined,
        explorerBaseUrl: config.get('EVM_EXPLORER_BASE_URL', 'https://etherscan.io')!,
      }),
    );

    // Registered to prove the interface is pluggable across chain families
    // (plan §6); both throw ChainAdapterNotImplementedError until Phase 2.
    registry.register(new BitcoinChainAdapterStub());
    registry.register(new SolanaChainAdapterStub());

    return registry;
  },
};
