'use client';

import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import Graph from 'graphology';
import forceAtlas2 from 'graphology-layout-forceatlas2';
import Sigma from 'sigma';
import { explorerLink } from '../lib/api-client';
import { assignHierarchy, bundleEdges, computeDepths, type EdgeBundle, type HopBand } from './graph-layout';
import type { AssetRef, GraphEdge, GraphNode, Subgraph } from '../lib/types';

export interface GraphCanvasHandle {
  /** One-click locate & center a node across the map (plan A9). */
  focusNode: (nodeId: string) => void;
}

interface GraphCanvasProps {
  subgraph: Subgraph;
  onNodeClick: (nodeId: string) => void;
  selectedNodeId?: string | null;
  /** Seed/subject addresses - hop 0 of the hierarchy layout. */
  rootIds?: string[];
}

type LayoutMode = 'hierarchy' | 'organic';

/** Hop depth read as a colour ramp: the deeper the shade, the closer to the
 * seed. Gives "how far from the subject is this?" at a glance, which is the
 * question the whole canvas exists to answer. */
const HOP_COLORS = ['#12266b', '#2f4fd8', '#5f7cf0', '#93a8f7', '#bfcbfb'];
const FLAGGED_COLOR = '#dc2626';
const ENTITY_COLOR = '#9333ea';
const TOKEN_COLOR = '#d97706';
const FADED_NODE = '#dfe3ea';
const FADED_EDGE = '#eceff4';
const ACTIVE_EDGE = '#3b5bff';
const NEIGHBOUR_EDGE = '#8b96a8';

function nodeColor(node: GraphNode, hop: number): string {
  if (node.kind === 'Address' && node.flagged) return FLAGGED_COLOR;
  if (node.kind === 'Entity') return ENTITY_COLOR;
  if (node.kind === 'Token') return TOKEN_COLOR;
  return HOP_COLORS[Math.min(hop, HOP_COLORS.length - 1)];
}

function shortAddress(address: string): string {
  return address.length > 14 ? `${address.slice(0, 8)}…${address.slice(-6)}` : address;
}

function nodeLabel(node: GraphNode): string {
  if (node.kind === 'Address') return shortAddress(node.address);
  if (node.kind === 'Entity') return node.label ?? shortAddress(node.id);
  return node.asset.symbol ?? shortAddress(node.id);
}

function edgeBaseColor(kind: GraphEdge['kind']): string {
  if (kind === 'PART_OF_CLUSTER') return '#c9a6f0';
  if (kind === 'INTERACTED_WITH') return '#cfd5de';
  return '#b9c1cd';
}

/**
 * Amounts arrive as raw base units; token decimals are only known when the
 * adapter could resolve them, so fall back to showing the raw integer rather
 * than silently implying a wrong scale.
 *
 * Everything here is optional-chained on purpose: the graph is an append-only
 * store that still holds edges written by earlier builds carrying nothing but
 * their merge key, and a missing `asset` must not take the whole canvas down.
 */
function formatAmount(edge: GraphEdge): string {
  if (edge.kind !== 'VALUE_TRANSFER') return '';
  if (edge.amount == null) return '—';
  const asset: Partial<AssetRef> = edge.asset ?? {};
  const symbol =
    asset.symbol ?? (asset.contractAddress ? shortAddress(asset.contractAddress) : '');
  const decimals = asset.decimals;
  if (decimals == null) return `${edge.amount} ${symbol}`.trim();
  try {
    const raw = BigInt(edge.amount);
    const base = 10n ** BigInt(decimals);
    const whole = (raw / base).toLocaleString('en-US');
    const fraction = (raw % base).toString().padStart(decimals, '0').slice(0, 5).replace(/0+$/, '');
    return `${whole}${fraction ? `.${fraction}` : ''} ${symbol}`.trim();
  } catch {
    return `${edge.amount} ${symbol}`.trim();
  }
}

function formatTimestamp(value: string | undefined): string {
  const parsed = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return '—';
  return new Date(parsed).toLocaleString();
}

export const GraphCanvas = forwardRef<GraphCanvasHandle, GraphCanvasProps>(
  ({ subgraph, onNodeClick, selectedNodeId, rootIds = [] }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const bandLabelsRef = useRef<HTMLDivElement>(null);
    const sigmaRef = useRef<Sigma | null>(null);
    const graphRef = useRef<Graph | null>(null);

    const [layout, setLayout] = useState<LayoutMode>('hierarchy');
    const [bands, setBands] = useState<HopBand[]>([]);
    const [hoveredEdge, setHoveredEdge] = useState<EdgeBundle | null>(null);
    const [pinnedEdge, setPinnedEdge] = useState<EdgeBundle | null>(null);

    // Reducers run on every frame and must never close over stale React state,
    // so the interaction state they read lives in refs; the state above exists
    // only to drive the overlay panels.
    const hoveredNodeRef = useRef<string | null>(null);
    const activeEdgeRef = useRef<string | null>(null);
    /** A clicked edge stays lit after the pointer leaves it. */
    const pinnedEdgeKeyRef = useRef<string | null>(null);
    const selectedNodeRef = useRef<string | null>(selectedNodeId ?? null);
    selectedNodeRef.current = selectedNodeId ?? null;

    // rootIds is a fresh array on every parent render; keying the layout effect
    // on its contents avoids rebuilding the whole graph on unrelated renders.
    const rootKey = rootIds.join(',');

    useEffect(() => {
      if (!containerRef.current) return;

      // multi: true - two addresses can carry several edge kinds between them,
      // and a simple graph throws on the second one regardless of key.
      const graph = new Graph({ multi: true });
      for (const node of subgraph.nodes) {
        const id = (node as { id: string }).id;
        if (graph.hasNode(id)) continue;
        graph.addNode(id, { rawNode: node, x: 0, y: 0 });
      }
      for (const bundle of bundleEdges(subgraph.edges)) {
        if (!graph.hasNode(bundle.fromId) || !graph.hasNode(bundle.toId)) continue;
        const count = bundle.transfers.length;
        graph.addEdgeWithKey(bundle.key, bundle.fromId, bundle.toId, {
          bundle,
          color: edgeBaseColor(bundle.kind),
          // log scale: a 200-transfer pair should read as heavier than a
          // 2-transfer one without drowning the canvas in a single fat band.
          size: 0.9 + Math.min(4.5, Math.log2(count + 1)),
          label: '',
        });
      }

      const depths = computeDepths(graph, rootIds);
      let hopBands: HopBand[] = [];
      if (graph.order > 0) {
        if (layout === 'hierarchy') {
          hopBands = assignHierarchy(graph, depths);
        } else {
          graph.forEachNode((id) => {
            graph.setNodeAttribute(id, 'x', Math.random());
            graph.setNodeAttribute(id, 'y', Math.random());
          });
          forceAtlas2.assign(graph, { iterations: 150, settings: { gravity: 1 } });
        }
      }

      graph.forEachNode((id, attrs) => {
        const node = attrs['rawNode'] as GraphNode;
        const hop = depths.get(id) ?? 0;
        const degree = graph.degree(id);
        graph.mergeNodeAttributes(id, {
          hop,
          // Size by connectivity so hubs (exchanges, mixers, contracts) stand
          // out from the one-off counterparties hanging off them.
          size: (hop === 0 ? 11 : 4.5) + Math.min(9, Math.sqrt(degree) * 1.5),
          label: nodeLabel(node),
          color: nodeColor(node, hop),
        });
      });

      setBands(hopBands);
      graphRef.current = graph;

      /**
       * Nodes that stay lit; everything else fades. Null means "no focus".
       * Memoised on the interaction state it derives from - the reducers below
       * call this once per node *and* once per edge on every single frame, and
       * rebuilding a hub's neighbour set that often is quadratic.
       */
      let focusCache: { key: string; set: Set<string> | null } | null = null;
      const focusSet = (): Set<string> | null => {
        const key = `${activeEdgeRef.current}|${hoveredNodeRef.current}|${selectedNodeRef.current}`;
        if (focusCache && focusCache.key === key) return focusCache.set;

        let set: Set<string> | null = null;
        const edgeKey = activeEdgeRef.current;
        const anchor = hoveredNodeRef.current ?? selectedNodeRef.current;
        if (edgeKey && graph.hasEdge(edgeKey)) {
          const [source, target] = graph.extremities(edgeKey);
          set = new Set([source, target]);
        } else if (anchor && graph.hasNode(anchor)) {
          set = new Set<string>([anchor]);
          graph.forEachNeighbor(anchor, (neighbor) => (set as Set<string>).add(neighbor));
        }

        focusCache = { key, set };
        return set;
      };

      const sigma = new Sigma(graph, containerRef.current, {
        renderEdgeLabels: true,
        enableEdgeEvents: true,
        defaultEdgeType: 'arrow',
        defaultEdgeColor: '#b9c1cd',
        labelColor: { color: '#1a1d23' },
        labelFont: 'ui-sans-serif, system-ui, sans-serif',
        labelSize: 11,
        labelWeight: '500',
        // Only the bigger (more connected) nodes get a permanent label; the
        // long tail is still readable on hover, but doesn't paint the canvas
        // grey with overlapping hex strings.
        labelRenderedSizeThreshold: 9,
        edgeLabelFont: 'ui-sans-serif, system-ui, sans-serif',
        edgeLabelSize: 11,
        edgeLabelColor: { color: '#1a1d23' },
        zIndex: true,
        nodeReducer: (id, data) => {
          const res = { ...data };
          const focus = focusSet();
          if (!focus) return res;
          if (focus.has(id)) {
            res['zIndex'] = 2;
            res['forceLabel'] = true;
          } else {
            res['color'] = FADED_NODE;
            res['label'] = '';
            res['zIndex'] = 0;
          }
          return res;
        },
        edgeReducer: (key, data) => {
          const res = { ...data };
          const bundle = data['bundle'] as EdgeBundle;
          if (activeEdgeRef.current === key) {
            res['color'] = ACTIVE_EDGE;
            res['size'] = (data['size'] as number) + 2;
            res['zIndex'] = 3;
            res['label'] = edgeSummary(bundle);
            return res;
          }
          const focus = focusSet();
          if (!focus) return res;
          const [source, target] = graph.extremities(key);
          if (focus.has(source) && focus.has(target)) {
            res['color'] = NEIGHBOUR_EDGE;
            res['zIndex'] = 1;
          } else {
            res['color'] = FADED_EDGE;
            res['zIndex'] = 0;
          }
          return res;
        },
      });

      const rerender = () => sigma.refresh({ skipIndexation: true });
      const setCursor = (value: string) => {
        if (containerRef.current) containerRef.current.style.cursor = value;
      };

      sigma.on('clickNode', ({ node }) => {
        activeEdgeRef.current = null;
        pinnedEdgeKeyRef.current = null;
        setPinnedEdge(null);
        onNodeClick(node);
      });
      sigma.on('enterNode', ({ node }) => {
        hoveredNodeRef.current = node;
        setCursor('pointer');
        rerender();
      });
      sigma.on('leaveNode', () => {
        hoveredNodeRef.current = null;
        setCursor('default');
        rerender();
      });
      sigma.on('enterEdge', ({ edge }) => {
        activeEdgeRef.current = edge;
        setHoveredEdge(graph.getEdgeAttribute(edge, 'bundle') as EdgeBundle);
        setCursor('pointer');
        rerender();
      });
      sigma.on('leaveEdge', () => {
        activeEdgeRef.current = pinnedEdgeKeyRef.current;
        setHoveredEdge(null);
        setCursor('default');
        rerender();
      });
      sigma.on('clickEdge', ({ edge }) => {
        const bundle = graph.getEdgeAttribute(edge, 'bundle') as EdgeBundle;
        pinnedEdgeKeyRef.current = edge;
        activeEdgeRef.current = edge;
        setPinnedEdge(bundle);
        rerender();
      });
      sigma.on('clickStage', () => {
        pinnedEdgeKeyRef.current = null;
        activeEdgeRef.current = null;
        setPinnedEdge(null);
        rerender();
      });

      // Hop captions are HTML, not WebGL, so they have to be re-anchored to the
      // camera on every frame rather than drawn once.
      sigma.on('afterRender', () => {
        const host = bandLabelsRef.current;
        if (!host) return;
        hopBands.forEach((band, i) => {
          const el = host.children[i] as HTMLElement | undefined;
          if (!el) return;
          const top = sigma.graphToViewport({ x: band.x, y: band.yMin });
          const bottom = sigma.graphToViewport({ x: band.x, y: band.yMax });
          el.style.transform = `translate(-50%, -100%) translate(${top.x}px, ${
            Math.min(top.y, bottom.y) - 14
          }px)`;
        });
      });

      sigmaRef.current = sigma;

      return () => {
        sigma.kill();
        sigmaRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [subgraph, layout, rootKey]);

    useEffect(() => {
      pinnedEdgeKeyRef.current = null;
      setPinnedEdge(null);
      setHoveredEdge(null);
    }, [subgraph, layout]);

    // The hop captions are plain DOM, positioned by the `afterRender` handler.
    // They only mount on the render *after* setBands(), by which point Sigma
    // has already drawn its first frame - without forcing one more render they
    // would sit untransformed in the canvas's top-left corner until the user
    // happened to pan.
    useEffect(() => {
      sigmaRef.current?.refresh({ skipIndexation: true });
    }, [bands]);

    useEffect(() => {
      const graph = graphRef.current;
      if (!graph) return;
      graph.forEachNode((id) => {
        graph.setNodeAttribute(id, 'highlighted', selectedNodeId != null && id === selectedNodeId);
      });
      sigmaRef.current?.refresh({ skipIndexation: true });
    }, [selectedNodeId]);

    useImperativeHandle(ref, () => ({
      focusNode: (nodeId: string) => {
        const sigma = sigmaRef.current;
        const graph = graphRef.current;
        if (!sigma || !graph || !graph.hasNode(nodeId)) return;
        // Camera coordinates live in Sigma's normalized render space, not the
        // raw graphology x/y attributes - getNodeDisplayData is the position
        // Sigma actually renders the node at, and the only one the camera
        // understands. Passing raw layout coordinates here pans the camera
        // to empty space whenever they're outside roughly [0, 1].
        const display = sigma.getNodeDisplayData(nodeId);
        if (!display) return;
        sigma.getCamera().animate({ x: display.x, y: display.y, ratio: 0.5 }, { duration: 400 });
      },
    }));

    const isEmpty = subgraph.nodes.length === 0;
    const detailEdge = hoveredEdge ?? pinnedEdge;

    return (
      <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden' }}>
        <div ref={containerRef} style={{ width: '100%', height: '100%', background: '#ffffff' }} />

        {!isEmpty && layout === 'hierarchy' && (
          <div ref={bandLabelsRef} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            {bands.map((band) => (
              <div
                key={band.depth}
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  whiteSpace: 'nowrap',
                  fontSize: '0.68rem',
                  fontWeight: 600,
                  letterSpacing: '0.05em',
                  textTransform: 'uppercase',
                  color: 'var(--text-faint)',
                  background: 'rgba(255,255,255,0.85)',
                  border: '1px solid var(--border)',
                  borderRadius: 999,
                  padding: '0.2rem 0.55rem',
                }}
              >
                {band.depth === 0 ? 'Seed' : `Hop ${band.depth}`} · {band.count}
              </div>
            ))}
          </div>
        )}

        {!isEmpty && (
          <div
            style={{
              position: 'absolute',
              top: '0.75rem',
              left: '0.75rem',
              display: 'flex',
              gap: '0.4rem',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
                overflow: 'hidden',
                boxShadow: 'var(--shadow-sm)',
              }}
            >
              {(['hierarchy', 'organic'] as LayoutMode[]).map((mode) => (
                <button
                  key={mode}
                  onClick={() => setLayout(mode)}
                  style={{
                    border: 'none',
                    borderRadius: 0,
                    fontSize: '0.72rem',
                    padding: '0.3rem 0.65rem',
                    background: layout === mode ? 'var(--accent-bg)' : 'transparent',
                    color: layout === mode ? 'var(--accent)' : 'var(--text-dim)',
                    fontWeight: layout === mode ? 600 : 500,
                  }}
                >
                  {mode === 'hierarchy' ? '⌗ Hop tree' : '✳ Organic'}
                </button>
              ))}
            </div>
            <div
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--border)',
                borderRadius: 'var(--radius-sm)',
                boxShadow: 'var(--shadow-sm)',
                fontSize: '0.72rem',
                color: 'var(--text-dim)',
                padding: '0.3rem 0.6rem',
              }}
            >
              {subgraph.nodes.length} addresses · {subgraph.edges.length} transfers
            </div>
          </div>
        )}

        {!isEmpty && (
          <div
            style={{
              position: 'absolute',
              top: '0.75rem',
              right: '0.75rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
            }}
          >
            {[
              { label: '＋', title: 'Zoom in', run: () => sigmaRef.current?.getCamera().animatedZoom() },
              { label: '－', title: 'Zoom out', run: () => sigmaRef.current?.getCamera().animatedUnzoom() },
              { label: '⤢', title: 'Fit to view', run: () => sigmaRef.current?.getCamera().animatedReset() },
            ].map((control) => (
              <button
                key={control.title}
                title={control.title}
                onClick={control.run}
                style={{
                  width: 30,
                  height: 30,
                  padding: 0,
                  fontSize: '0.85rem',
                  background: 'var(--surface)',
                  border: '1px solid var(--border)',
                  boxShadow: 'var(--shadow-sm)',
                }}
              >
                {control.label}
              </button>
            ))}
          </div>
        )}

        {!isEmpty && !detailEdge && (
          <div
            style={{
              position: 'absolute',
              bottom: '0.75rem',
              left: '0.75rem',
              background: 'var(--surface)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              boxShadow: 'var(--shadow-sm)',
              padding: '0.5rem 0.7rem',
              fontSize: '0.7rem',
              color: 'var(--text-dim)',
              display: 'grid',
              gap: '0.25rem',
            }}
          >
            {[
              { color: HOP_COLORS[0], text: 'Seed' },
              { color: HOP_COLORS[1], text: 'Hop 1' },
              { color: HOP_COLORS[2], text: 'Hop 2+' },
              { color: FLAGGED_COLOR, text: 'Flagged' },
              { color: ENTITY_COLOR, text: 'Entity' },
            ].map((item) => (
              <div key={item.text} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span
                  style={{
                    width: 9,
                    height: 9,
                    borderRadius: '50%',
                    background: item.color,
                    flexShrink: 0,
                  }}
                />
                {item.text}
              </div>
            ))}
            <div style={{ marginTop: '0.15rem', color: 'var(--text-faint)' }}>
              Hover a line to trace it · click to pin
            </div>
          </div>
        )}

        {detailEdge && (
          <EdgeDetails
            bundle={detailEdge}
            pinned={detailEdge === pinnedEdge && !hoveredEdge}
            onClose={() => {
              pinnedEdgeKeyRef.current = null;
              activeEdgeRef.current = null;
              setPinnedEdge(null);
              sigmaRef.current?.refresh({ skipIndexation: true });
            }}
          />
        )}

        {isEmpty && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              pointerEvents: 'none',
              padding: '2rem',
            }}
          >
            <div style={{ textAlign: 'center', maxWidth: 320 }}>
              <div style={{ fontSize: '2rem', marginBottom: '0.6rem' }}>🕸️</div>
              <h3 style={{ fontSize: '0.95rem', color: 'var(--text)' }}>No traced entities yet</h3>
              <p style={{ color: 'var(--text-dim)', fontSize: '0.83rem', margin: '0.4rem 0 0' }}>
                Add a seed address in the sidebar and run a trace to start building this
                case&apos;s flow-of-funds graph.
              </p>
            </div>
          </div>
        )}
      </div>
    );
  },
);

GraphCanvas.displayName = 'GraphCanvas';

function edgeSummary(bundle: EdgeBundle | undefined): string {
  if (!bundle) return '';
  const count = bundle.transfers.length;
  if (bundle.kind !== 'VALUE_TRANSFER') return `${bundle.kind.replace(/_/g, ' ').toLowerCase()}`;
  return count === 1 ? formatAmount(bundle.transfers[0]) : `${count} transfers`;
}

function addressOf(nodeId: string): string {
  return nodeId.slice(nodeId.lastIndexOf(':') + 1);
}

function chainOf(nodeId: string): string {
  return nodeId.slice(0, nodeId.lastIndexOf(':'));
}

/** The transactions behind one aggregated arrow - the detail the bundling
 * hides, surfaced on demand instead of drawn permanently. */
function EdgeDetails({
  bundle,
  pinned,
  onClose,
}: {
  bundle: EdgeBundle;
  pinned: boolean;
  onClose: () => void;
}) {
  const shown = bundle.transfers.slice(0, 8);
  const chainId = chainOf(bundle.fromId);

  return (
    <div
      className="card"
      style={{
        position: 'absolute',
        bottom: '0.75rem',
        left: '0.75rem',
        width: 'min(380px, calc(100% - 1.5rem))',
        boxShadow: 'var(--shadow-md)',
        padding: '0.7rem 0.8rem',
        fontSize: '0.75rem',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '0.45rem',
        }}
      >
        <strong style={{ fontSize: '0.78rem' }}>
          {bundle.transfers.length} {bundle.kind === 'VALUE_TRANSFER' ? 'transfer' : 'link'}
          {bundle.transfers.length === 1 ? '' : 's'}
        </strong>
        {pinned && (
          <button className="ghost" onClick={onClose} style={{ fontSize: '0.7rem', padding: '0.1rem 0.35rem' }}>
            ✕
          </button>
        )}
      </div>

      <div
        style={{
          fontFamily: 'var(--font-mono)',
          fontSize: '0.7rem',
          color: 'var(--text-dim)',
          marginBottom: '0.5rem',
        }}
      >
        {shortAddress(addressOf(bundle.fromId))} → {shortAddress(addressOf(bundle.toId))}
      </div>

      <div style={{ display: 'grid', gap: '0.3rem', maxHeight: 180, overflowY: 'auto' }}>
        {shown.map((transfer, i) =>
          transfer.kind === 'VALUE_TRANSFER' ? (
            <div
              key={`${transfer.txHash}-${transfer.index}-${i}`}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: '0.5rem',
                borderBottom: '1px solid var(--border)',
                paddingBottom: '0.25rem',
              }}
            >
              <span style={{ fontWeight: 500 }}>{formatAmount(transfer)}</span>
              <span style={{ color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>
                {formatTimestamp(transfer.timestamp)}{' '}
                {transfer.txHash && (
                  <a
                    href={explorerLink(transfer.chainId || chainId, 'tx', transfer.txHash)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    ↗
                  </a>
                )}
              </span>
            </div>
          ) : (
            <div key={i} style={{ color: 'var(--text-dim)' }}>
              {transfer.kind.replace(/_/g, ' ').toLowerCase()}
            </div>
          ),
        )}
        {bundle.transfers.length > shown.length && (
          <div style={{ color: 'var(--text-faint)' }}>
            +{bundle.transfers.length - shown.length} more…
          </div>
        )}
      </div>
    </div>
  );
}
