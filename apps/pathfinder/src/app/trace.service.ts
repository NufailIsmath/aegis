import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common';
import type { CanonicalTx, GraphEdge, GraphNode, Subgraph } from '@org/canonical-model';
import { GRAPH_STORE, GraphStore } from '@org/graph-store';
import { EntityFlagged, EVENT_SUBJECTS, NATS_EVENT_BUS, NatsEventBus } from '@org/event-contracts';
import { ChainDataClient } from './chain-data-client.service.js';

export interface TraceRequest {
  chainId: string;
  seedAddresses: string[];
  maxHops: number;
  investigationId: string;
}

/**
 * Pathfinder's tracing engine (plan §10): auto-expands outward from seed
 * addresses so investigators never map hops by hand (A2), applies a basic
 * reduction pass at ingestion (A3), and re-taints the graph the moment
 * Watchtower flags an entity (X1) - full reduction-pipeline tuning and
 * BTC co-spend clustering are Phase 4, out of scope here.
 */
@Injectable()
export class TraceService implements OnModuleInit {
  private readonly logger = new Logger(TraceService.name);

  constructor(
    @Inject(GRAPH_STORE) private readonly graphStore: GraphStore,
    @Inject(NATS_EVENT_BUS) private readonly eventBus: NatsEventBus,
    private readonly chainData: ChainDataClient,
  ) {}

  onModuleInit(): void {
    this.eventBus.subscribe(EVENT_SUBJECTS.entityFlagged, (payload) =>
      this.handleEntityFlagged(payload).catch((err) =>
        this.logger.error(`Failed to apply entity.flagged taint: ${err}`),
      ),
    );
  }

  async trace(request: TraceRequest): Promise<Subgraph> {
    const { chainId, seedAddresses, maxHops, investigationId } = request;
    const visited = new Set<string>();
    // chain-data's activity feed always returns addresses lowercase
    // (Alchemy's enhanced API and decoded log topics both do) - normalizing
    // the frontier the same way keeps `visited` dedup correct and, more
    // importantly, keeps the seed node id built below in sync with the
    // lowercase ids that toGraphElements/upsertNodes actually wrote, so
    // graphStore.traverse() finds the freshly-written subgraph instead of
    // silently returning empty because a checksummed seed address diverged
    // by case from what's actually in the graph.
    let frontier = seedAddresses.map((a) => this.normalizeAddress(chainId, a));

    for (let hop = 0; hop < maxHops && frontier.length > 0; hop++) {
      const nextFrontier = new Set<string>();

      for (const address of frontier) {
        if (visited.has(address)) continue;
        visited.add(address);

        const activity = await this.chainData.getAddressActivity(chainId, address);
        const { nodes, edges } = this.toGraphElements(chainId, activity.items);
        await this.graphStore.upsertNodes(nodes);
        await this.graphStore.upsertEdges(edges);

        for (const tx of activity.items) {
          for (const transfer of tx.transfers) {
            const from = this.normalizeAddress(chainId, transfer.from);
            const to = this.normalizeAddress(chainId, transfer.to);
            if (from !== address) nextFrontier.add(from);
            if (to !== address) nextFrontier.add(to);
          }
        }
      }

      frontier = [...nextFrontier];
    }

    const seedIds = seedAddresses.map((a) => this.addressId(chainId, a));
    const subgraph = await this.graphStore.traverse(seedIds, maxHops);

    await this.eventBus.publish(EVENT_SUBJECTS.graphUpdated, {
      investigationId,
      addedNodeIds: subgraph.nodes.map((n) => (n as { id: string }).id),
      addedEdgeIds: [],
      reason: 'trace-expansion',
      updatedAt: new Date().toISOString(),
    });

    return subgraph;
  }

  /** Hop depth for redisplaying a case's saved subjects (e.g. on page
   * load) - a flat exact-match lookup would only ever show edges directly
   * between two subjects, discarding everything a prior trace discovered
   * and persisted around them. Fixed at a small depth rather than the
   * original trace's maxHops (not stored per-subject) - good enough to
   * show real context without re-walking a potentially large graph on
   * every reload. */
  private readonly subjectRedisplayHops = 2;

  async querySubgraph(nodeIds: string[]): Promise<Subgraph> {
    // These ids come straight from the frontend, built from case-mgmt's
    // stored subject addresses (whatever casing the user originally typed)
    // - not from trace()'s own normalized seedIds. Same mismatch as
    // addressId() above: without this, re-querying by subject after a
    // trace (e.g. on page load, or right after runTrace()'s loadCase())
    // returns empty even though the trace itself wrote real data, because
    // the checksummed subject id never matches the lowercase id actually
    // stored on the node.
    const normalized = nodeIds.map((id) => this.normalizeNodeId(id));
    return this.graphStore.traverse(normalized, this.subjectRedisplayHops);
  }

  private normalizeNodeId(id: string): string {
    const lastColon = id.lastIndexOf(':');
    const chainId = id.slice(0, lastColon);
    const address = id.slice(lastColon + 1);
    return `${chainId}:${this.normalizeAddress(chainId, address)}`;
  }

  /** Reduction pass (A3): collapses self-transfers, keeps everything else -
   * dust-threshold filtering needs per-asset decimals to be meaningful and is
   * left to Phase 4's configurable pipeline rather than guessed here. */
  private toGraphElements(
    chainId: string,
    txs: CanonicalTx[],
  ): { nodes: GraphNode[]; edges: GraphEdge[] } {
    const nodes = new Map<string, GraphNode>();
    const edges: GraphEdge[] = [];

    for (const tx of txs) {
      for (const transfer of tx.transfers) {
        if (transfer.from === transfer.to) continue; // self-transfer collapse

        const fromId = this.addressId(chainId, transfer.from);
        const toId = this.addressId(chainId, transfer.to);
        nodes.set(fromId, { kind: 'Address', id: fromId, chainId, address: transfer.from });
        nodes.set(toId, { kind: 'Address', id: toId, chainId, address: transfer.to });

        edges.push({
          kind: 'VALUE_TRANSFER',
          fromId,
          toId,
          asset: transfer.asset,
          amount: transfer.amount,
          txHash: transfer.txHash,
          timestamp: transfer.timestamp,
          chainId,
          index: transfer.index,
        });
      }
    }

    return { nodes: [...nodes.values()], edges };
  }

  private async handleEntityFlagged(payload: EntityFlagged): Promise<void> {
    const flaggedNodes: GraphNode[] = payload.addresses.map((address, i) => ({
      kind: 'Address',
      id: this.addressId(payload.chainIds[i] ?? payload.chainIds[0], address),
      chainId: payload.chainIds[i] ?? payload.chainIds[0],
      address,
      flagged: true,
      typology: payload.typology,
      confidence: payload.confidence,
    }));

    await this.graphStore.upsertNodes(flaggedNodes);

    await this.eventBus.publish(EVENT_SUBJECTS.graphUpdated, {
      investigationId: 'all-open-cases',
      addedNodeIds: flaggedNodes.map((n) => (n as { id: string }).id),
      addedEdgeIds: [],
      reason: 'taint-propagation',
      updatedAt: new Date().toISOString(),
    });

    this.logger.log(
      `Taint propagated for ${flaggedNodes.length} address(es) flagged as ${payload.typology}`,
    );
  }

  private addressId(chainId: string, address: string): string {
    return `${chainId}:${this.normalizeAddress(chainId, address)}`;
  }

  /** EVM addresses are case-insensitive (EIP-55 checksum casing is a display
   * convention, not a distinct address) - lowercasing keeps a user-typed
   * checksummed address matching the always-lowercase addresses chain-data
   * returns. Left as-is for non-EVM chainIds, where casing can be semantic
   * (e.g. base58 Bitcoin/Solana addresses). */
  private normalizeAddress(chainId: string, address: string): string {
    return chainId.startsWith('eip155:') ? address.toLowerCase() : address;
  }
}
