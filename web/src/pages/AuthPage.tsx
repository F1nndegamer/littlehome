import { useState } from 'react';
import { Eye, EyeOff, Leaf, ShieldCheck } from 'lucide-react';
import { useAuth } from '../auth';
import { Field } from '../ui';
import { friendlyError } from '../utils';
import { Fireflies, TreehouseScene, useSkin } from '../woodland';
import { RainScene } from '../rain';
import { ForestScene } from '../forest';
import { HearthScene } from '../hearth';
import { DynamicAtmosphere, DynamicScene, useDynamicStatus } from '../dynamicVisuals';

export function AuthPage() {
  const { needsSetup, setup, login } = useAuth();
  const skin = useSkin();
  const dynamicStatus = useDynamicStatus();
  const [showPassword, setShowPassword] = useState(false);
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

  const inputType = showPassword ? 'text' : 'password';
  const hasScene = skin !== 'classic' && skin !== 'custom';
  const quote = skin === 'rain'
    ? 'Let the rain wash the day away.'
    : skin === 'forest'
      ? 'Take a slow breath among the pines.'
      : skin === 'hearth'
        ? 'Come in, rest by the fire.'
        : skin === 'dynamic'
          ? dynamicStatus.note
          : 'A quiet corner for your days.';

  return (
    <div className="auth-page">
      {skin === 'dynamic' && <DynamicAtmosphere />}
      <div className={`auth-shell ${hasScene ? 'has-scene' : ''}`} data-auth-skin={skin}>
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
            <div className="password-field">
              <input id="auth-password" className="input" type={inputType} autoComplete={needsSetup ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} required minLength={needsSetup ? 8 : 1} />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                title={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </Field>
          {needsSetup && (
            <Field label="Repeat password" htmlFor="auth-confirm">
              <div className="password-field">
                <input id="auth-confirm" className="input" type={inputType} autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} required minLength={8} />
              </div>
            </Field>
          )}
          {error && <div className="error-banner mb-2" role="alert">{error}</div>}
          <button className="btn btn-lg" type="submit" disabled={busy} style={{ width: '100%' }}>
            {busy ? 'One moment…' : needsSetup ? 'Create my LittleHome' : 'Sign in'}
          </button>
        </form>
        </div>
        {hasScene && (
          <aside className="auth-scene" aria-hidden="true">
            {skin === 'woodland' && <><Fireflies count={6} /><TreehouseScene /></>}
            {skin === 'rain' && <RainScene />}
            {skin === 'forest' && <ForestScene />}
            {skin === 'hearth' && <HearthScene />}
            {skin === 'dynamic' && <DynamicScene className="auth-dynamic-scene" />}
            <p className="auth-quote">{quote}</p>
          </aside>
        )}
      </div>
      <p className="auth-note"><ShieldCheck size={14} aria-hidden="true" /> Private by design. Everything stays on your own server.</p>
    </div>
  );
}
