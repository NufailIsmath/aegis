'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { api } from '../../../lib/api-client';
import { useRequireAuth } from '../../../lib/auth-context';
import { getSocket } from '../../../lib/socket';
import { GraphCanvas, type GraphCanvasHandle } from '../../../components/GraphCanvas';
import { EntityPanel } from '../../../components/EntityPanel';
import type { CaseDetail, GraphNode, Subgraph } from '../../../lib/types';

function nodeId(chainId: string, address: string): string {
  return `${chainId}:${address}`;
}

export default function CaseWorkspacePage() {
  const { caseId } = useParams<{ caseId: string }>();
  const { ready, token } = useRequireAuth();

  const [caseDetail, setCaseDetail] = useState<CaseDetail | null>(null);
  const [subgraph, setSubgraph] = useState<Subgraph>({ nodes: [], edges: [] });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [seedAddress, setSeedAddress] = useState('');
  const [seedChainId, setSeedChainId] = useState('eip155:1');
  const [maxHops, setMaxHops] = useState(2);
  const [tracing, setTracing] = useState(false);
  const [dossier, setDossier] = useState<unknown | null>(null);
  const [generatingDossier, setGeneratingDossier] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const graphRef = useRef<GraphCanvasHandle>(null);

  const refreshSubgraph = useCallback(async (subjectIds: string[]) => {
    if (subjectIds.length === 0) {
      setSubgraph({ nodes: [], edges: [] });
      return;
    }
    const result = await api.subgraph(subjectIds);
    setSubgraph(result);
  }, []);

  const loadCase = useCallback(async () => {
    const detail = await api.getCase(caseId);
    setCaseDetail(detail);
    await refreshSubgraph(detail.subjects.map((s) => nodeId(s.chainId, s.address)));
  }, [caseId, refreshSubgraph]);

  useEffect(() => {
    if (!token) return;
    loadCase();
  }, [token, loadCase]);

  // Realtime: live label edits + graph updates + taint propagation (plan A4, X1)
  useEffect(() => {
    if (!token || !caseDetail) return;
    const socket = getSocket(token);
    socket.emit('case:join', { caseId });

    const onGraphUpdated = () => {
      refreshSubgraph(caseDetail.subjects.map((s) => nodeId(s.chainId, s.address)));
    };
    const onEntityFlagged = () => {
      refreshSubgraph(caseDetail.subjects.map((s) => nodeId(s.chainId, s.address)));
    };
    const onLabelUpdated = () => {
      loadCase();
    };

    socket.on('graph:updated', onGraphUpdated);
    socket.on('entity:flagged', onEntityFlagged);
    socket.on('label:updated', onLabelUpdated);

    return () => {
      socket.off('graph:updated', onGraphUpdated);
      socket.off('entity:flagged', onEntityFlagged);
      socket.off('label:updated', onLabelUpdated);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, caseId, caseDetail?.subjects.length]);

  if (!ready || !token || !caseDetail) return null;

  // Hop 0 of the canvas's hierarchy layout: the addresses this case is
  // actually about, so every other node is drawn by its distance from them.
  const rootIds = caseDetail.subjects.map((s) => nodeId(s.chainId, s.address));

  const selectedNode: GraphNode | null =
    subgraph.nodes.find((n) => (n as { id: string }).id === selectedNodeId) ?? null;
  const selectedSubject =
    selectedNode?.kind === 'Address'
      ? caseDetail.subjects.find(
          (s) => nodeId(s.chainId, s.address) === (selectedNode as { id: string }).id,
        )
      : undefined;

  const runTrace = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setTracing(true);
    try {
      const traced = await api.trace(seedChainId, [seedAddress], maxHops, caseId);
      await api.addSubject(caseId, seedChainId, seedAddress);
      await loadCase();
      // loadCase()'s refreshSubgraph re-queries by the case's saved subjects,
      // which only shows edges directly between explicit subjects - it
      // doesn't know about everything this trace just discovered. Applying
      // the trace's own (already hop-expanded) result last means the canvas
      // shows what was actually just traced, not a narrower subjects-only view.
      setSubgraph(traced);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Trace failed');
    } finally {
      setTracing(false);
    }
  };

  const addSubject = async (chainId: string, address: string) => {
    await api.addSubject(caseId, chainId, address);
    await loadCase();
  };

  const updateSubject = (subjectId: string, label?: string, notes?: string) => {
    getSocket(token).emit('label:update', { caseId, subjectId, label, notes });
  };

  const flagEntity = async (chainId: string, address: string) => {
    const typology = window.prompt(
      'Typology (rug-pull, phishing-drainer, ponzi, pig-butchering, ransomware, sanctions-evasion, mixer-laundering, other)',
      'other',
    );
    if (!typology) return;
    await api.flagEntity([address], [chainId], typology, 0.75);
  };

  const generateDossier = async () => {
    setGeneratingDossier(true);
    try {
      setDossier(await api.generateDossier(caseId));
    } finally {
      setGeneratingDossier(false);
    }
  };

  return (
    <div style={{ display: 'grid', gridTemplateRows: 'auto 1fr', height: '100vh' }}>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.7rem 1.2rem',
          borderBottom: '1px solid var(--border)',
          background: 'var(--surface)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
          <Link
            href="/cases"
            style={{ fontSize: '0.85rem', color: 'var(--text-dim)', textDecoration: 'none' }}
          >
            ← Cases
          </Link>
          <span style={{ color: 'var(--border-strong)' }}>|</span>
          <strong style={{ fontSize: '0.95rem' }}>{caseDetail.title}</strong>
          <span className={`badge badge-${caseDetail.status}`}>{caseDetail.status}</span>
        </div>
        <button className="primary" onClick={generateDossier} disabled={generatingDossier}>
          {generatingDossier ? 'Generating…' : '📄 Generate dossier'}
        </button>
      </header>

      <div
        style={{
          display: 'grid',
          // clamp() instead of fixed px: sidebars shrink gracefully on
          // narrow/zoomed viewports rather than forcing the page wider than
          // the window (which showed up as clipped content at the edge).
          gridTemplateColumns: 'clamp(180px, 20vw, 260px) minmax(0, 1fr) clamp(240px, 24vw, 320px)',
          minHeight: 0,
          maxWidth: '100vw',
          overflowX: 'auto',
        }}
      >
        <aside
          style={{
            borderRight: '1px solid var(--border)',
            background: 'var(--surface)',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            minWidth: 0,
          }}
        >
          <div style={{ padding: '1rem', borderBottom: '1px solid var(--border)' }}>
            <h4
              style={{
                fontSize: '0.72rem',
                color: 'var(--text-faint)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.6rem',
              }}
            >
              Subjects ({caseDetail.subjects.length})
            </h4>
            {caseDetail.subjects.length === 0 ? (
              <p style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>
                No subjects yet — trace an address below.
              </p>
            ) : (
              <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: '0.3rem' }}>
                {caseDetail.subjects.map((s) => {
                  const id = nodeId(s.chainId, s.address);
                  const isSelected = id === selectedNodeId;
                  return (
                    <li key={s.id}>
                      <button
                        className={isSelected ? '' : 'ghost'}
                        style={{
                          width: '100%',
                          textAlign: 'left',
                          fontSize: '0.78rem',
                          fontWeight: isSelected ? 600 : 500,
                          background: isSelected ? 'var(--accent-bg)' : undefined,
                          borderColor: isSelected ? 'var(--accent)' : 'transparent',
                          color: isSelected ? 'var(--accent)' : 'var(--text)',
                        }}
                        onClick={() => {
                          setSelectedNodeId(id);
                          graphRef.current?.focusNode(id);
                        }}
                      >
                        {s.label || s.address.slice(0, 10) + '…'}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div style={{ padding: '1rem' }}>
            <h4
              style={{
                fontSize: '0.72rem',
                color: 'var(--text-faint)',
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                marginBottom: '0.6rem',
              }}
            >
              Trace new address
            </h4>
            <form onSubmit={runTrace} style={{ display: 'grid', gap: '0.5rem' }}>
              <select value={seedChainId} onChange={(e) => setSeedChainId(e.target.value)}>
                <option value="eip155:1">Ethereum</option>
                <option value="eip155:137">Polygon</option>
                <option value="eip155:8453">Base</option>
                <option value="eip155:56">BNB Smart Chain</option>
              </select>
              <input
                placeholder="0x…"
                value={seedAddress}
                onChange={(e) => setSeedAddress(e.target.value)}
                required
                style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)' }}
              />
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.78rem',
                }}
              >
                Max hops
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={maxHops}
                  onChange={(e) => setMaxHops(Number(e.target.value))}
                  style={{ width: 70 }}
                />
              </label>
              <button type="submit" className="primary" disabled={tracing}>
                {tracing ? 'Tracing…' : 'Trace'}
              </button>
            </form>
            {error && (
              <div
                style={{
                  color: 'var(--danger)',
                  background: 'var(--danger-bg)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '0.5rem 0.6rem',
                  fontSize: '0.75rem',
                  marginTop: '0.6rem',
                }}
              >
                {error}
              </div>
            )}
          </div>
        </aside>

        <main style={{ position: 'relative', minHeight: 0, minWidth: 0, background: 'var(--bg)' }}>
          <GraphCanvas
            ref={graphRef}
            subgraph={subgraph}
            selectedNodeId={selectedNodeId}
            onNodeClick={setSelectedNodeId}
            rootIds={rootIds}
          />
        </main>

        <aside
          style={{
            borderLeft: '1px solid var(--border)',
            background: 'var(--surface)',
            overflowY: 'auto',
            minWidth: 0,
          }}
        >
          <EntityPanel
            node={selectedNode}
            subject={selectedSubject}
            caseId={caseId}
            onAddSubject={addSubject}
            onUpdateSubject={updateSubject}
            onFlag={flagEntity}
          />
        </aside>
      </div>

      {dossier != null && (
        <div
          role="dialog"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 18, 24, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
          }}
          onClick={() => setDossier(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="card"
            style={{
              width: 'min(760px, 90vw)',
              maxHeight: '82vh',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: 'var(--shadow-lg)',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '1rem 1.2rem',
                borderBottom: '1px solid var(--border)',
              }}
            >
              <strong style={{ fontSize: '0.95rem' }}>Case dossier</strong>
              <button className="ghost" onClick={() => setDossier(null)}>
                ✕
              </button>
            </div>
            <pre
              style={{
                margin: 0,
                overflow: 'auto',
                background: 'var(--surface-alt)',
                padding: '1.2rem',
                fontSize: '0.75rem',
                lineHeight: 1.6,
              }}
            >
              {JSON.stringify(dossier, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
