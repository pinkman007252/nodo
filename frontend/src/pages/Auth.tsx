import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Logo } from '../components/ui';

const GOOGLE_ENABLED = import.meta.env.VITE_GOOGLE_AUTH_ENABLED === 'true';
type Mode = 'login' | 'register' | 'forgot' | 'reset';
const TITLES: Record<Mode, string> = { login: 'Welcome back', register: 'Create your NerdStream account', forgot: 'Reset your password', reset: 'Choose a new password' };

export default function Auth({ mode }: { mode: Mode }) {
  const auth = useAuth();
  const nav = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? '/';
  const [email, setEmail] = useState(''); const [password, setPassword] = useState(''); const [name, setName] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [info, setInfo] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setErr(''); setInfo(''); setBusy(true);
    try {
      if (mode === 'login') { await auth.signIn(email, password); nav(from, { replace: true }); }
      else if (mode === 'register') {
        const r = await auth.signUp(email, password, name);
        if (r.needsConfirmation) setInfo('Check your inbox to confirm your email, then log in.'); else nav('/onboarding', { replace: true });
      } else if (mode === 'forgot') { await auth.resetPassword(email); setInfo('If an account exists for that email, a reset link is on its way.'); }
      else { await auth.updatePassword(password); setInfo('Password updated.'); setTimeout(() => nav('/'), 800); }
    } catch (e) { setErr(e instanceof Error ? e.message : 'Something went wrong.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="container auth">
      <form className="panel" onSubmit={submit}>
        <Logo />
        <h1 style={{ fontSize: '1.5rem' }}>{TITLES[mode]}</h1>
        {!auth.configured && <div className="alert info">Authentication is not configured. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> (see README).</div>}
        {mode === 'register' && <div className="field"><label htmlFor="name">Display name</label><input id="name" className="input" required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} /></div>}
        {mode !== 'reset' && <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="email" required className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>}
        {mode !== 'forgot' && <div className="field"><label htmlFor="pw">{mode === 'reset' ? 'New password' : 'Password'}</label><input id="pw" type="password" required minLength={8} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} className="input" value={password} onChange={(e) => setPassword(e.target.value)} /></div>}
        {err && <div className="alert err" role="alert">{err}</div>}
        {info && <div className="alert info" role="status">{info}</div>}
        <button className="btn primary" disabled={busy || !auth.configured}>{busy ? 'Please wait…' : { login: 'Log in', register: 'Create account', forgot: 'Send reset link', reset: 'Update password' }[mode]}</button>
        {GOOGLE_ENABLED && (mode === 'login' || mode === 'register') && (
          <button type="button" className="btn" disabled={!auth.configured} onClick={() => auth.signInWithGoogle().catch((e) => setErr(e.message))}>Continue with Google</button>
        )}
        <div className="faint">
          {mode === 'login' && <><Link to="/forgot-password">Forgot password?</Link> · <Link to="/register">Create an account</Link></>}
          {mode === 'register' && <>Already have an account? <Link to="/login">Log in</Link></>}
          {mode === 'forgot' && <Link to="/login">Back to log in</Link>}
        </div>
      </form>
    </div>
  );
}
