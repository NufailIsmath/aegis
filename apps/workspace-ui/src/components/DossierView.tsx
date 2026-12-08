'use client';

import { useEffect, useMemo, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { explorerLink } from '../lib/api-client';
import { formatAmount, formatTimestamp, shortAddress } from '../lib/format';
import type { AddressNode, Dossier, ValueTransferEdge } from '../lib/types';

interface DossierViewProps {
  dossier: Dossier;
  onClose: () => void;
  onAskAnalyst?: () => void;
}

/** Same normalisation Pathfinder applies to node ids: EVM addresses are
 * case-insensitive, so a checksummed subject must still match its lowercase
 * graph node - otherwise labels silently fail to show against transfers. */
function normalizeId(chainId: string, address: string): string {
  return `${chainId}:${chainId.startsWith('eip155:') ? address.toLowerCase() : address}`;
}

function addressOf(nodeId: string): string {
  return nodeId.slice(nodeId.lastIndexOf(':') + 1);
}

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'case';
}

/**
 * Readable rendering of scribe's dossier. Portalled to <body> so print CSS
 * can hide the whole workspace behind it and print just the report - which
 * is also how "Save as PDF" works (the browser's print dialog), without
 * pulling a PDF library into the bundle.
 */
export function DossierView({ dossier, onClose, onAskAnalyst }: DossierViewProps) {
  const { caseExport } = dossier;

  const labels = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of caseExport.subjects) {
      if (s.label) map.set(normalizeId(s.chainId, s.address), s.label);
    }
    return map;
  }, [caseExport.subjects]);

  const addressNodes = useMemo(
    () => caseExport.nodes.filter((n): n is AddressNode => n.kind === 'Address'),
    [caseExport.nodes],
  );
  const flaggedById = useMemo(
    () => new Map(addressNodes.filter((n) => n.flagged).map((n) => [n.id, n])),
    [addressNodes],
  );
  const transfers = useMemo(
    () =>
      caseExport.edges
        .filter((e): e is ValueTransferEdge => e.kind === 'VALUE_TRANSFER')
        .sort((a, b) => (Date.parse(a.timestamp) || 0) - (Date.parse(b.timestamp) || 0)),
    [caseExport.edges],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fileBase = `dossier-${slugify(caseExport.title)}-${caseExport.generatedAt.slice(0, 10)}`;

  const downloadJson = () => {
    const blob = new Blob([JSON.stringify(dossier, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileBase}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printPdf = () => {
    // The browser uses document.title as the default PDF filename.
    const previousTitle = document.title;
    document.title = fileBase;
    window.print();
    document.title = previousTitle;
  };

  const partyCell = (nodeId: string) => {
    const label = labels.get(nodeId);
    const flagged = flaggedById.has(nodeId);
    return (
      <span title={addressOf(nodeId)} style={{ color: flagged ? 'var(--danger)' : undefined }}>
        {label ? <strong>{label}</strong> : <code>{shortAddress(addressOf(nodeId))}</code>}
        {flagged && ' ⚠'}
      </span>
    );
  };

  return createPortal(
    <div
      className="dossier-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Case dossier"
      onClick={onClose}
    >
      <div className="card dossier-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="dossier-toolbar no-print">
          <strong style={{ fontSize: '0.95rem' }}>Case dossier</strong>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            {onAskAnalyst && <button onClick={onAskAnalyst}>🧠 Ask AI about this</button>}
            <button onClick={downloadJson}>Download JSON</button>
            <button className="primary" onClick={printPdf}>
              Print / Save as PDF
            </button>
            <button className="ghost" onClick={onClose} aria-label="Close">
              ✕
            </button>
          </div>
        </div>

        <div className="dossier-body">
          <header style={{ marginBottom: '1.5rem' }}>
            <div className="dossier-eyebrow">Investigation dossier</div>
            <h2 style={{ fontSize: '1.5rem', margin: '0.25rem 0 0.5rem' }}>{caseExport.title}</h2>
            <div className="dossier-meta">
              <span>Case ID: <code>{caseExport.caseId}</code></span>
              <span>Generated: {formatTimestamp(caseExport.generatedAt)}</span>
            </div>
          </header>

          <div className="dossier-stats">
            <Stat label="Subjects" value={caseExport.subjects.length} />
            <Stat label="Addresses traced" value={addressNodes.length} />
            <Stat label="Value transfers" value={transfers.length} />
            <Stat label="Flagged" value={flaggedById.size} danger={flaggedById.size > 0} />
          </div>

          <DossierSection n={1} title="Executive summary">
            <p>{dossier.executiveSummary}</p>
          </DossierSection>

          <DossierSection n={2} title="Subjects">
            {caseExport.subjects.length === 0 ? (
              <p className="dossier-empty">No subjects have been added to this case.</p>
            ) : (
              <table className="dossier-table">
                <thead>
                  <tr>
                    <th>Label</th>
                    <th>Address</th>
                    <th>Chain</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {caseExport.subjects.map((s) => {
                    const flagged = flaggedById.get(normalizeId(s.chainId, s.address));
                    return (
                      <tr key={`${s.chainId}:${s.address}`}>
                        <td>{s.label || <span className="dossier-empty">Unlabeled</span>}</td>
                        <td>
                          <a href={explorerLink(s.chainId, 'address', s.address)} target="_blank" rel="noreferrer">
                            <code style={{ wordBreak: 'break-all' }}>{s.address}</code>
                          </a>
                        </td>
                        <td>{s.chainId}</td>
                        <td>
                          {flagged ? (
                            <span style={{ color: 'var(--danger)', fontWeight: 600 }}>
                              Flagged: {flagged.typology}
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </DossierSection>

          <DossierSection n={3} title="Flagged entities">
            {flaggedById.size === 0 ? (
              <p className="dossier-empty">{dossier.entityProfiles}</p>
            ) : (
              <table className="dossier-table">
                <thead>
                  <tr>
                    <th>Address</th>
                    <th>Label</th>
                    <th>Typology</th>
                    <th style={{ textAlign: 'right' }}>Confidence</th>
                  </tr>
                </thead>
                <tbody>
                  {[...flaggedById.values()].map((n) => (
                    <tr key={n.id}>
                      <td>
                        <code style={{ wordBreak: 'break-all' }}>{n.address}</code>
                      </td>
                      <td>{labels.get(n.id) ?? '—'}</td>
                      <td>{n.typology ?? '—'}</td>
                      <td style={{ textAlign: 'right' }}>
                        {n.confidence != null ? `${Math.round(n.confidence * 100)}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </DossierSection>

          <DossierSection n={4} title="Flow of funds">
            {transfers.length === 0 ? (
              <p className="dossier-empty">No traced value transfers are in scope for this case.</p>
            ) : (
              <>
                <p style={{ color: 'var(--text-dim)', fontSize: '0.8rem', marginTop: 0 }}>
                  {transfers.length} transfer(s) in chronological order. Labeled subjects are shown by
                  name; ⚠ marks a Watchtower-flagged address.
                </p>
                <table className="dossier-table">
                  <thead>
                    <tr>
                      <th>Time</th>
                      <th>From</th>
                      <th>To</th>
                      <th style={{ textAlign: 'right' }}>Amount</th>
                      <th>Tx</th>
                    </tr>
                  </thead>
                  <tbody>
                    {transfers.map((t) => (
                      <tr key={`${t.txHash}:${t.index}:${t.fromId}:${t.toId}`}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatTimestamp(t.timestamp)}</td>
                        <td>{partyCell(t.fromId)}</td>
                        <td>{partyCell(t.toId)}</td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{formatAmount(t)}</td>
                        <td>
                          <a href={explorerLink(t.chainId, 'tx', t.txHash)} target="_blank" rel="noreferrer" title={t.txHash}>
                            <code>{shortAddress(t.txHash)}</code>
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </DossierSection>

          <DossierSection n={5} title="Risk assessment">
            <p>{dossier.riskAssessment}</p>
          </DossierSection>

          <DossierSection n={6} title="Recommended next steps">
            <p>{dossier.recommendedNextSteps}</p>
          </DossierSection>

          <footer className="dossier-footer">
            {dossier.groundedByLLM
              ? 'Narrative sections were drafted by a language model and verified against the extracted case facts.'
              : 'All sections were generated from fixed templates over the extracted case facts. No AI-written content.'}{' '}
            Amounts are shown in token units where decimals are known, otherwise in raw base units.
          </footer>

          <details className="no-print" style={{ marginTop: '1.25rem' }}>
            <summary style={{ cursor: 'pointer', color: 'var(--text-dim)', fontSize: '0.8rem' }}>
              Raw JSON
            </summary>
            <pre className="dossier-raw">{JSON.stringify(dossier, null, 2)}</pre>
          </details>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Stat({ label, value, danger }: { label: string; value: number; danger?: boolean }) {
  return (
    <div className="dossier-stat">
      <div style={{ fontSize: '1.4rem', fontWeight: 600, color: danger ? 'var(--danger)' : undefined }}>
        {value}
      </div>
      <div style={{ fontSize: '0.75rem', color: 'var(--text-dim)' }}>{label}</div>
    </div>
  );
}

function DossierSection({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="dossier-section">
      <h3>
        <span style={{ color: 'var(--text-faint)', marginRight: '0.4rem' }}>{n}.</span>
        {title}
      </h3>
      {children}
    </section>
  );
}
