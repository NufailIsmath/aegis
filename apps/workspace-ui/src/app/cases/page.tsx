'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { api } from '../../lib/api-client';
import { useRequireAuth } from '../../lib/auth-context';
import type { CaseSummary } from '../../lib/types';

function StatusBadge({ status }: { status: CaseSummary['status'] }) {
  return <span className={`badge badge-${status}`}>{status}</span>;
}

export default function CasesPage() {
  const { ready, token, user, logout } = useRequireAuth();
  const router = useRouter();
  const [cases, setCases] = useState<CaseSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    if (!token) return;
    api
      .listCases()
      .then(setCases)
      .finally(() => setLoading(false));
  }, [token]);

  if (!ready || !token) return null;

  const createCase = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      const created = await api.createCase(title, description || undefined);
      router.push(`/cases/${created.id}`);
    } finally {
      setCreating(false);
    }
  };

  return (
    <div style={{ minHeight: '100vh' }}>
      <div
        style={{
          background: 'var(--surface)',
          borderBottom: '1px solid var(--border)',
        }}
      >
        <div
          style={{
            maxWidth: 1080,
            margin: '0 auto',
            padding: '1rem 2rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: 30,
                height: 30,
                borderRadius: 8,
                background: 'var(--accent)',
                color: 'white',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 700,
                fontSize: '0.9rem',
              }}
            >
              A
            </div>
            <strong style={{ fontSize: '1rem' }}>Aegis</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <span style={{ color: 'var(--text-dim)', fontSize: '0.85rem' }}>{user?.email}</span>
            <button
              className="ghost"
              onClick={() => {
                logout();
                router.replace('/');
              }}
            >
              Log out
            </button>
          </div>
        </div>
      </div>

      <div style={{ maxWidth: 1080, margin: '0 auto', padding: '2rem' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            marginBottom: '1.5rem',
          }}
        >
          <div>
            <h1 style={{ fontSize: '1.4rem' }}>Cases</h1>
            <p style={{ color: 'var(--text-dim)', margin: '0.25rem 0 0', fontSize: '0.85rem' }}>
              {loading ? 'Loading…' : `${cases.length} investigation${cases.length === 1 ? '' : 's'}`}
            </p>
          </div>
          <button className="primary" onClick={() => setShowForm((v) => !v)}>
            {showForm ? 'Cancel' : '+ New case'}
          </button>
        </div>

        {showForm && (
          <form
            onSubmit={createCase}
            className="card"
            style={{
              display: 'flex',
              gap: '0.6rem',
              marginBottom: '1.5rem',
              padding: '1.1rem',
            }}
          >
            <input
              placeholder="Case title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              autoFocus
              style={{ flex: 1 }}
            />
            <input
              placeholder="Description (optional)"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ flex: 2 }}
            />
            <button type="submit" className="primary" disabled={creating}>
              {creating ? 'Creating…' : 'Create'}
            </button>
          </form>
        )}

        {loading ? (
          <div style={{ color: 'var(--text-dim)', padding: '2rem 0' }}>Loading cases…</div>
        ) : cases.length === 0 ? (
          <div
            className="card"
            style={{
              padding: '3rem 2rem',
              textAlign: 'center',
              color: 'var(--text-dim)',
            }}
          >
            <div style={{ fontSize: '1.8rem', marginBottom: '0.5rem' }}>🗂️</div>
            <h3 style={{ fontSize: '1rem', color: 'var(--text)' }}>No cases yet</h3>
            <p style={{ fontSize: '0.85rem', margin: '0.4rem 0 1.2rem' }}>
              Create your first case to start tracing addresses and building an investigation.
            </p>
            <button className="primary" onClick={() => setShowForm(true)}>
              + New case
            </button>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))',
              gap: '1rem',
            }}
          >
            {cases.map((c) => (
              <Link
                key={c.id}
                href={`/cases/${c.id}`}
                className="card"
                style={{
                  display: 'block',
                  padding: '1.1rem',
                  color: 'inherit',
                  textDecoration: 'none',
                  transition: 'box-shadow 0.15s ease, transform 0.1s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.boxShadow = 'var(--shadow-md)';
                  e.currentTarget.style.transform = 'translateY(-1px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.boxShadow = '';
                  e.currentTarget.style.transform = '';
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-start',
                    gap: '0.6rem',
                  }}
                >
                  <strong style={{ fontSize: '0.95rem' }}>{c.title}</strong>
                  <StatusBadge status={c.status} />
                </div>
                {c.description && (
                  <p
                    style={{
                      color: 'var(--text-dim)',
                      margin: '0.5rem 0 0',
                      fontSize: '0.83rem',
                      lineHeight: 1.5,
                    }}
                  >
                    {c.description}
                  </p>
                )}
                <p style={{ color: 'var(--text-faint)', fontSize: '0.75rem', margin: '0.8rem 0 0' }}>
                  Opened {new Date(c.createdAt).toLocaleDateString()}
                </p>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
