import { Controller, Get, Inject, Param, Query } from '@nestjs/common';
import { EVENT_SUBJECTS, NATS_EVENT_BUS, NatsEventBus } from '@org/event-contracts';
import { ChainAdapterRegistry } from '@org/chain-adapters';
import { CHAIN_ADAPTER_REGISTRY } from './chain-registry.provider.js';

// Guarded globally by ServiceTokenGuard (see app.module.ts) - chain-data is
// an internal-only service per the plan §5 topology (only pathfinder calls
// it), never exposed through the gateway to end users.
@Controller()
export class ChainDataController {
  constructor(
    @Inject(CHAIN_ADAPTER_REGISTRY) private readonly registry: ChainAdapterRegistry,
    @Inject(NATS_EVENT_BUS) private readonly eventBus: NatsEventBus,
  ) {}

  @Get('chains')
  listChains() {
    return this.registry.list().map((adapter) => ({
      chainId: adapter.chainId,
      family: adapter.family,
    }));
  }

  @Get('chains/:chainId/tx/:txHash')
  async getTransaction(@Param('chainId') chainId: string, @Param('txHash') txHash: string) {
    return this.registry.get(chainId).getTransaction(txHash);
  }

  @Get('chains/:chainId/address/:address/activity')
  async getAddressActivity(
    @Param('chainId') chainId: string,
    @Param('address') address: string,
    @Query('cursor') cursor?: string,
  ) {
    const page = await this.registry.get(chainId).getAddressActivity(address, cursor);

    await this.eventBus.publish(EVENT_SUBJECTS.blockIndexed, {
      chainId,
      blockNumber: page.items.at(-1)?.blockNumber ?? 0,
      txCount: page.items.length,
      indexedAt: new Date().toISOString(),
    });

    return page;
  }

  @Get('chains/:chainId/address/:address/balance')
  async getBalance(
    @Param('chainId') chainId: string,
    @Param('address') address: string,
    @Query('contractAddress') contractAddress?: string,
  ) {
    return this.registry
      .get(chainId)
      .getBalance(address, contractAddress ? { chainId, contractAddress } : undefined);
  }

  @Get('chains/:chainId/explorer-url')
  explorerUrl(
    @Param('chainId') chainId: string,
    @Query('kind') kind: 'tx' | 'address',
    @Query('id') id: string,
  ) {
    return { url: this.registry.get(chainId).explorerUrl(kind, id) };
  }
}
