'use client';

import { useEffect, useState } from 'react';
import { api } from '../lib/api-client';
import type { CaseSubject, GraphNode } from '../lib/types';

interface EntityPanelProps {
  node: GraphNode | null;
  subject: CaseSubject | undefined;
  caseId: string;
  onAddSubject: (chainId: string, address: string) => Promise<void>;
  onUpdateSubject: (subjectId: string, label?: string, notes?: string) => void;
  onFlag: (chainId: string, address: string) => Promise<void>;
}

function Section({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ padding: '1rem', borderBottom: '1px solid var(--border)' }}>{children}</div>
  );
}

export function EntityPanel({
  node,
  subject,
  onAddSubject,
  onUpdateSubject,
  onFlag,
}: EntityPanelProps) {
  const [label, setLabel] = useState(subject?.label ?? '');
  const [notes, setNotes] = useState(subject?.notes ?? '');
  const [explorerUrl, setExplorerUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setLabel(subject?.label ?? '');
    setNotes(subject?.notes ?? '');
  }, [subject]);

  useEffect(() => {
    setExplorerUrl(null);
    if (node?.kind === 'Address') {
      api.explorerUrl(node.chainId, 'address', node.address).then(setExplorerUrl);
    }
  }, [node]);

  if (!node) {
    return (
      <div
        style={{
          padding: '2rem 1.2rem',
          color: 'var(--text-dim)',
          fontSize: '0.85rem',
          textAlign: 'center',
        }}
      >
        <div style={{ fontSize: '1.6rem', marginBottom: '0.4rem' }}>👆</div>
        Select a node on the graph to see its details.
      </div>
    );
  }

  if (node.kind !== 'Address') {
    return (
      <Section>
        <h3 style={{ fontSize: '0.95rem' }}>{node.kind}</h3>
        <p style={{ color: 'var(--text-dim)', fontSize: '0.83rem', wordBreak: 'break-all' }}>
          {node.id}
        </p>
      </Section>
    );
  }

  return (
    <div>
      <Section>
        <div
          style={{
            fontFamily: 'var(--font-mono)',
            fontSize: '0.8rem',
            wordBreak: 'break-all',
            lineHeight: 1.5,
            background: 'var(--surface-alt)',
            padding: '0.6rem 0.7rem',
            borderRadius: 'var(--radius-sm)',
          }}
        >
          {node.address}
        </div>
        <p style={{ color: 'var(--text-dim)', fontSize: '0.78rem', margin: '0.5rem 0 0' }}>
          {node.chainId}
        </p>
      </Section>

      {node.flagged && (
        <Section>
          <div
            style={{
              background: 'var(--danger-bg)',
              color: 'var(--danger)',
              padding: '0.6rem 0.75rem',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.8rem',
              display: 'flex',
              gap: '0.5rem',
            }}
          >
            <span>⚠</span>
            <span>
              Flagged by Watchtower as <strong>{node.typology}</strong> (confidence{' '}
              {node.confidence})
            </span>
          </div>
        </Section>
      )}

      {explorerUrl && (
        <Section>
          <a href={explorerUrl} target="_blank" rel="noreferrer">
            <button style={{ width: '100%' }}>View on block explorer ↗</button>
          </a>
        </Section>
      )}

      <Section>
        {subject ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              Label
              <input value={label} onChange={(e) => setLabel(e.target.value)} />
            </label>
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              Case notes
              <textarea rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>
            <button className="primary" onClick={() => onUpdateSubject(subject.id, label, notes)}>
              Save label & notes
            </button>
          </div>
        ) : (
          <button
            className="primary"
            style={{ width: '100%' }}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onAddSubject(node.chainId, node.address);
              } finally {
                setBusy(false);
              }
            }}
          >
            + Add to case as a subject
          </button>
        )}
      </Section>

      <Section>
        <button
          className="danger-outline"
          style={{ width: '100%' }}
          onClick={() => onFlag(node.chainId, node.address)}
        >
          Flag as illicit (Watchtower)
        </button>
      </Section>
    </div>
  );
}
