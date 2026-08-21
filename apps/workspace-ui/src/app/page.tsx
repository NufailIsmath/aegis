'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { api, ApiError } from '../lib/api-client';
import { useAuth } from '../lib/auth-context';

export default function LoginPage() {
  const router = useRouter();
  const { login, token } = useAuth();
  const [mode, setMode] = useState<'login' | 'bootstrap'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agencyName, setAgencyName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (token) {
    router.replace('/cases');
    return null;
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const { accessToken } =
        mode === 'login'
          ? await api.login(email, password)
          : await api.bootstrap(agencyName, email, password);
      login(accessToken);
      router.push('/cases');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
        padding: '1.5rem',
      }}
    >
      <div style={{ width: 380, display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
          <div
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              background: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'white',
              fontWeight: 700,
              fontSize: '1.1rem',
              boxShadow: 'var(--shadow-md)',
            }}
          >
            A
          </div>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1.05rem' }}>Aegis</div>
            <div style={{ color: 'var(--text-dim)', fontSize: '0.78rem' }}>
              Blockchain forensics &amp; intelligence
            </div>
          </div>
        </div>

        <form
          onSubmit={submit}
          className="card"
          style={{
            padding: '2rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1.1rem',
          }}
        >
          <div>
            <h1 style={{ fontSize: '1.2rem' }}>
              {mode === 'login' ? 'Log in to your workspace' : 'Set up a new agency'}
            </h1>
            <p style={{ color: 'var(--text-dim)', margin: '0.3rem 0 0', fontSize: '0.85rem' }}>
              {mode === 'login'
                ? 'Enter your credentials to continue an investigation.'
                : 'This creates the first agency and its admin account.'}
            </p>
          </div>

          {mode === 'bootstrap' && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              Agency name
              <input
                value={agencyName}
                onChange={(e) => setAgencyName(e.target.value)}
                placeholder="e.g. Metro Financial Crimes Unit"
                required
              />
            </label>
          )}

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            Email
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@agency.gov"
              required
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              minLength={8}
              required
            />
          </label>

          {error && (
            <div
              style={{
                background: 'var(--danger-bg)',
                color: 'var(--danger)',
                padding: '0.6rem 0.8rem',
                borderRadius: 'var(--radius-sm)',
                fontSize: '0.83rem',
              }}
            >
              {error}
            </div>
          )}

          <button type="submit" className="primary" disabled={busy} style={{ marginTop: '0.2rem' }}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create agency & admin'}
          </button>

          <button
            type="button"
            className="ghost"
            onClick={() => {
              setError(null);
              setMode(mode === 'login' ? 'bootstrap' : 'login');
            }}
            style={{ fontSize: '0.8rem', color: 'var(--text-dim)' }}
          >
            {mode === 'login'
              ? 'First time here? Bootstrap a new agency →'
              : '← Already have an account? Log in'}
          </button>
        </form>
      </div>
    </div>
  );
}
