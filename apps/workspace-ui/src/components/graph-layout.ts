import type Graph from 'graphology';
import type { GraphEdge } from '../lib/types';

/**
 * Layout + edge-aggregation helpers for the investigation canvas.
 *
 * The default force layout drew a hairball: every transaction was its own
 * line, and the only structure visible was "some blobs". Tracing is a
 * fundamentally *layered* question - "what did the seed touch, then what did
 * those touch" - so the canvas lays hops out as left-to-right bands and
 * collapses repeated transfers between the same pair into one weighted arrow.
 */

/**
 * Every transfer between the same (from, to, kind) triple collapses into one
 * rendered edge. A busy pair routinely has dozens of individual transactions;
 * drawing each as its own line said nothing that "x34" on a single thicker
 * arrow doesn't, and made the pair impossible to click.
 */
export interface EdgeBundle {
  key: string;
  fromId: string;
  toId: string;
  kind: GraphEdge['kind'];
  transfers: GraphEdge[];
}

export function bundleEdges(edges: GraphEdge[]): EdgeBundle[] {
  const bundles = new Map<string, EdgeBundle>();
  for (const edge of edges) {
    const key = `${edge.fromId}|${edge.toId}|${edge.kind}`;
    let bundle = bundles.get(key);
    if (!bundle) {
      bundle = { key, fromId: edge.fromId, toId: edge.toId, kind: edge.kind, transfers: [] };
      bundles.set(key, bundle);
    }
    bundle.transfers.push(edge);
  }
  return [...bundles.values()];
}

/** A hop level, in graph coordinates, so the canvas can caption it. */
export interface HopBand {
  depth: number;
  x: number;
  yMin: number;
  yMax: number;
  count: number;
}

const ROW_GAP = 1;
const SUB_COLUMN_GAP = 2.6;
const BAND_GAP = 7;

/**
 * Hop distance from the seed address(es). Falls back to the most-connected
 * unplaced node whenever a root can't be matched or a component is
 * disconnected, so no node is silently dropped from the canvas.
 */
export function computeDepths(graph: Graph, rootIds: string[]): Map<string, number> {
  const depths = new Map<string, number>();
  const queue: string[] = [];
  const push = (id: string, depth: number) => {
    if (depths.has(id)) return;
    depths.set(id, depth);
    queue.push(id);
  };

  // Root ids come from the case's stored subjects, whose casing is whatever
  // the investigator originally typed; graph ids are always lowercase for EVM
  // chains, so match case-insensitively rather than missing the seed entirely.
  const byLowerId = new Map(graph.nodes().map((id) => [id.toLowerCase(), id]));
  for (const raw of rootIds) {
    const id = byLowerId.get(raw.toLowerCase());
    if (id) push(id, 0);
  }

  const byDegree = graph.nodes().sort((a, b) => graph.degree(b) - graph.degree(a));
  let head = 0;
  for (;;) {
    while (head < queue.length) {
      const current = queue[head++];
      const depth = depths.get(current) as number;
      graph.forEachNeighbor(current, (neighbor) => push(neighbor, depth + 1));
    }
    const next = byDegree.find((id) => !depths.has(id));
    if (!next) break;
    push(next, 0);
  }

  return depths;
}

/**
 * Writes x/y onto every node and returns one band per hop level.
 *
 * Hub addresses fan out to hundreds of counterparties, so a band wider than
 * `rowCap` wraps into sub-columns instead of becoming a mile-high one-node-wide
 * strip - sigma preserves aspect ratio when it fits the graph to the viewport,
 * and an extreme ratio renders as an unreadable sliver.
 */
export function assignHierarchy(graph: Graph, depths: Map<string, number>): HopBand[] {
  const layers: string[][] = [];
  for (const [id, depth] of depths) {
    (layers[depth] ??= []).push(id);
  }

  const indexInLayer = new Map<string, number>();
  layers.forEach((layer, depth) => {
    if (depth === 0) {
      layer.sort((a, b) => graph.degree(b) - graph.degree(a));
    } else {
      // Barycentre ordering: sit each node next to whichever previous-band
      // nodes point at it, so the lines between bands stay roughly parallel
      // instead of crossing the full height of the canvas.
      const barycentre = new Map<string, number>();
      for (const id of layer) {
        let sum = 0;
        let seen = 0;
        graph.forEachNeighbor(id, (neighbor) => {
          const index = indexInLayer.get(neighbor);
          if (index != null && depths.get(neighbor) === depth - 1) {
            sum += index;
            seen++;
          }
        });
        barycentre.set(id, seen > 0 ? sum / seen : Number.POSITIVE_INFINITY);
      }
      layer.sort((a, b) => {
        const av = barycentre.get(a) as number;
        const bv = barycentre.get(b) as number;
        if (av === bv) return graph.degree(b) - graph.degree(a);
        // Infinity - Infinity is NaN, which would corrupt the sort; compare
        // the (unequal) values directly instead of subtracting.
        return av < bv ? -1 : 1;
      });
    }
    layer.forEach((id, index) => indexInLayer.set(id, index));
  });

  const rowCap = Math.max(10, Math.ceil(Math.sqrt(graph.order) * 1.6));
  const bands: HopBand[] = [];
  let cursorX = 0;

  layers.forEach((layer, depth) => {
    const columns = Math.max(1, Math.ceil(layer.length / rowCap));
    const perColumn = Math.ceil(layer.length / columns);
    let yMin = 0;
    let yMax = 0;

    layer.forEach((id, index) => {
      const column = Math.floor(index / perColumn);
      const row = index % perColumn;
      const rowsInColumn = Math.min(perColumn, layer.length - column * perColumn);
      const x = cursorX + column * SUB_COLUMN_GAP;
      const y = (row - (rowsInColumn - 1) / 2) * ROW_GAP;
      graph.setNodeAttribute(id, 'x', x);
      graph.setNodeAttribute(id, 'y', y);
      yMin = Math.min(yMin, y);
      yMax = Math.max(yMax, y);
    });

    const width = (columns - 1) * SUB_COLUMN_GAP;
    bands.push({ depth, x: cursorX + width / 2, yMin, yMax, count: layer.length });
    cursorX += width + BAND_GAP;
  });

  return bands;
}
