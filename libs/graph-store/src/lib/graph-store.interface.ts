import type { GraphEdge, GraphNode, Subgraph } from '@org/canonical-model';

/**
 * The tracing engine's storage abstraction (plan §3.1/§11 Phase 3): Pathfinder
 * talks only to this interface, never to Postgres+AGE/Memgraph/Neo4j
 * directly, so the backend can be swapped as graphs outgrow the MVP path.
 */
export interface GraphStore {
  upsertNodes(nodes: GraphNode[]): Promise<void>;
  upsertEdges(edges: GraphEdge[]): Promise<void>;

  /** Outward auto-expansion from one or more seed node ids, up to maxHops. */
  traverse(seedIds: string[], maxHops: number): Promise<Subgraph>;

  /** Fetch exactly the given nodes plus any edges directly between them. */
  querySubgraph(nodeIds: string[]): Promise<Subgraph>;
}

export const GRAPH_STORE = 'GRAPH_STORE';
