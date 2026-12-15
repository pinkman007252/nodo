import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { get, send } from '../services/api';
import type { Category, Difficulty } from '../types';
import { ErrorState } from '../components/ui';
import { LANGS, LEVELS, cap } from '../utils';
import { useAuth } from '../context/AuthContext';

export default function Onboarding() {
  const nav = useNavigate(); const qc = useQueryClient(); const { profile } = useAuth();
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [level, setLevel] = useState<Difficulty | null>(null);
  const [lang, setLang] = useState<'en' | 'ta' | 'hi'>('en');
  const cats = useQuery({ queryKey: ['categories'], queryFn: async () => (await get<Category[]>('/categories')).data });

  const save = useMutation({
    mutationFn: () => send('PUT', '/profile', { interests: picked, learning_level: level, preferred_language: lang, onboarded: true }),
    onSuccess: async () => { await qc.invalidateQueries({ queryKey: ['profile'] }); qc.invalidateQueries({ queryKey: ['recommended'] }); nav('/', { replace: true }); },
  });
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="container auth"><div className="panel" style={{ width: 'min(640px,100%)' }}>
      <div className="steps" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className={i <= step ? 'on' : ''} />)}</div>
      {step === 0 && <div className="stack">
        <h1>Welcome to NerdStream{profile?.display_name ? `, ${profile.display_name}` : ''}.</h1>
        <p className="muted">Your curiosity deserves better content. Let’s build your knowledge feed. Everything after this is optional.</p>
      </div>}
      {step === 1 && <div className="stack"><h2>What do you want to learn about?</h2><p className="muted">Pick as many as you like, or skip.</p>
        {cats.isError ? <ErrorState error={cats.error} retry={() => cats.refetch()} /> :
          <div className="chips wrap">{(cats.data ?? []).map((c) => <button key={c.id} className={`chip ${picked.includes(c.id) ? 'on' : ''}`} aria-pressed={picked.includes(c.id)} onClick={() => toggle(c.id)}>{c.name}</button>)}</div>}
      </div>}
      {step === 2 && <div className="stack"><h2>Where are you starting from?</h2>
        <div className="chips wrap">{LEVELS.map((l) => <button key={l} className={`chip ${level === l ? 'on' : ''}`} aria-pressed={level === l} onClick={() => setLevel(level === l ? null : l)}>{cap(l)}</button>)}</div></div>}
      {step === 3 && <div className="stack"><h2>Preferred language</h2>
        <div className="chips wrap">{(Object.keys(LANGS) as (keyof typeof LANGS)[]).map((l) => <button key={l} className={`chip ${lang === l ? 'on' : ''}`} aria-pressed={lang === l} onClick={() => setLang(l)}>{LANGS[l]}</button>)}</div>
        <p className="faint">You can change any of this later in your profile.</p></div>}
      {save.isError && <ErrorState error={save.error} />}
      <div className="row between">
        <button className="btn ghost" disabled={step === 0} onClick={() => setStep(step - 1)}>Back</button>
        {step < 3 ? <div className="row"><button className="btn ghost" onClick={() => setStep(step + 1)}>{step === 0 ? '' : 'Skip'}</button><button className="btn primary" onClick={() => setStep(step + 1)}>{step === 0 ? 'Get started' : 'Continue'}</button></div>
          : <button className="btn primary" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? 'Building your feed…' : 'Build my feed'}</button>}
      </div>
    </div></div>
  );
}
