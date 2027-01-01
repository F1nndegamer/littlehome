import { useState } from 'react';
import { Leaf } from 'lucide-react';
import { useAuth } from '../auth';
import { Field } from '../ui';
import { friendlyError } from '../utils';

export function AuthPage() {
  const { needsSetup, setup, login } = useAuth();
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (needsSetup && password !== confirm) { setError('The passwords do not match'); return; }
    setBusy(true);
    try {
      if (needsSetup) await setup(username.trim(), password, displayName.trim() || undefined);
      else await login(username.trim(), password);
    } catch (err) {
      setError(friendlyError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="brand">
          <span className="brand-mark"><Leaf size={19} /></span>
          <span>
            <span className="brand-name">LittleHome</span>
            <span className="brand-sub" style={{ display: 'block' }}>your cozy corner</span>
          </span>
        </div>
        <h1>{needsSetup ? 'Welcome home' : 'Welcome back'}</h1>
        <p className="muted mb-3">
          {needsSetup
            ? 'Create your private account. Everything you write stays on your own server.'
            : 'Sign in to continue to your personal space.'}
        </p>
        <form onSubmit={(e) => void submit(e)}>
          <Field label="Username" htmlFor="auth-username">
            <input id="auth-username" className="input" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
          </Field>
          {needsSetup && (
            <Field label="Display name (optional)" htmlFor="auth-name">
              <input id="auth-name" className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="What should LittleHome call you?" />
            </Field>
          )}
          <Field label="Password" htmlFor="auth-password" hint={needsSetup ? 'At least 8 characters.' : undefined}>
            <input id="auth-password" className="input" type="password" autoComplete={needsSetup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={needsSetup ? 8 : 1} />
          </Field>
          {needsSetup && (
            <Field label="Repeat password" htmlFor="auth-confirm">
              <input id="auth-confirm" className="input" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
            </Field>
          )}
          {error && <div className="error-banner mb-2" role="alert">{error}</div>}
          <button className="btn btn-lg" type="submit" disabled={busy} style={{ width: '100%' }}>
            {busy ? 'One moment…' : needsSetup ? 'Create my LittleHome' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
