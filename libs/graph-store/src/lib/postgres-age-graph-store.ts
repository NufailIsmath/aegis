import type { Pool } from 'pg';
import type { GraphEdge, GraphNode, Subgraph } from '@org/canonical-model';
import { GraphStore } from './graph-store.interface.js';
import {
  AgeEdge,
  AgeVertex,
  cypherList,
  cypherMap,
  cypherString,
  parseAgtype,
  reviveProperties,
} from './cypher-utils.js';

/**
 * Atlas graph store backed by PostgreSQL + Apache AGE (plan §3.1's lighter
 * MVP path) - openCypher queries run through AGE's `cypher()` function on
 * the same Postgres instance used for the relational system-of-record.
 */
export class PostgresAgeGraphStore implements GraphStore {
  constructor(
    private readonly pool: Pool,
    private readonly graphName = 'atlas',
  ) {}

  async upsertNodes(nodes: GraphNode[]): Promise<void> {
    for (const node of nodes) {
      const { kind, id, ...rest } = node as GraphNode & { id: string; kind: string };
      const query = `
        MERGE (n:${kind} {id: ${cypherString(id)}})
        SET n += ${cypherMap(rest)}
        RETURN n
      `;
      await this.runCypher(query, [{ name: 'n', type: 'agtype' }]);
    }
  }

  async upsertEdges(edges: GraphEdge[]): Promise<void> {
    for (const edge of edges) {
      const { kind, fromId, toId, ...rest } = edge as GraphEdge & {
        fromId: string;
        toId: string;
        kind: string;
      };
      const mergeKey = this.edgeMergeKey(edge);
      const mergeKeyClause = Object.keys(mergeKey).length ? cypherMap(mergeKey) : '{}';

      const query = `
        MATCH (a {id: ${cypherString(fromId)}}), (b {id: ${cypherString(toId)}})
        MERGE (a)-[r:${kind} ${mergeKeyClause}]->(b)
        SET r += ${cypherMap(rest)}
        RETURN r
      `;
      await this.runCypher(query, [{ name: 'r', type: 'agtype' }]);
    }
  }

  async traverse(seedIds: string[], maxHops: number): Promise<Subgraph> {
    const idList = cypherList(seedIds);
    const hops = Math.max(1, Math.min(maxHops, 10));

    const reachableRows = await this.runCypher<{ id: string }>(
      `
        MATCH (seed) WHERE seed.id IN ${idList}
        MATCH (seed)-[*1..${hops}]-(other)
        RETURN DISTINCT other.id AS id
      `,
      [{ name: 'id', type: 'agtype' }],
    );

    const nodeIds = new Set(seedIds);
    for (const row of reachableRows) nodeIds.add(parseAgtype<string>(row.id));

    return this.querySubgraph([...nodeIds]);
  }

  async querySubgraph(nodeIds: string[]): Promise<Subgraph> {
    if (nodeIds.length === 0) return { nodes: [], edges: [] };
    const idList = cypherList(nodeIds);

    const nodeRows = await this.runCypher<{ n: string }>(
      `MATCH (n) WHERE n.id IN ${idList} RETURN n`,
      [{ name: 'n', type: 'agtype' }],
    );
    const nodes = nodeRows.map((row) => this.toGraphNode(parseAgtype<AgeVertex>(row.n)));

    const edgeRows = await this.runCypher<{ r: string; fromId: string; toId: string }>(
      `
        MATCH (a)-[r]->(b) WHERE a.id IN ${idList} AND b.id IN ${idList}
        RETURN r, a.id AS fromId, b.id AS toId
      `,
      [
        { name: 'r', type: 'agtype' },
        { name: 'fromId', type: 'agtype' },
        { name: 'toId', type: 'agtype' },
      ],
    );
    const edges = edgeRows.map((row) =>
      this.toGraphEdge(
        parseAgtype<AgeEdge>(row.r),
        parseAgtype<string>(row.fromId),
        parseAgtype<string>(row.toId),
      ),
    );

    return { nodes, edges };
  }

  private edgeMergeKey(edge: GraphEdge): Record<string, unknown> {
    if (edge.kind === 'VALUE_TRANSFER') {
      return { txHash: edge.txHash, index: edge.index };
    }
    return {};
  }

  private toGraphNode(vertex: AgeVertex): GraphNode {
    return { kind: vertex.label, ...reviveProperties(vertex.properties) } as GraphNode;
  }

  private toGraphEdge(edge: AgeEdge, fromId: string, toId: string): GraphEdge {
    return { kind: edge.label, fromId, toId, ...reviveProperties(edge.properties) } as GraphEdge;
  }

  private async runCypher<T = Record<string, string>>(
    cypherBody: string,
    columns: Array<{ name: string; type: string }>,
  ): Promise<T[]> {
    // Double-quoted: Postgres folds an unquoted identifier to lowercase, so
    // an unquoted `fromId` comes back as a `fromid` key on the result row -
    // silently `undefined` for any camelCase column name (bit us for real
    // once a trace actually returned edges to parse).
    const columnClause = columns.map((c) => `"${c.name}" ${c.type}`).join(', ');
    const sql = `SELECT * FROM cypher(${cypherString(this.graphName)}, $$ ${cypherBody} $$) AS (${columnClause});`;

    const client = await this.pool.connect();
    try {
      await client.query("LOAD 'age'; SET search_path = ag_catalog, \"$user\", public;");
      const result = await client.query(sql);
      return result.rows as T[];
    } finally {
      client.release();
    }
  }
}
