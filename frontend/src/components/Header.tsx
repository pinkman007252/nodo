import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { BookOpen, HelpCircle, History, LogOut, Menu, Moon, Search, Settings, Shield, Sun } from 'lucide-react';
import { Logo } from './ui';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';
import { useDebounce } from '../hooks/useDebounce';
import { get } from '../services/api';

export default function Header() {
  const { session, profile, signOut } = useAuth();
  const { theme, toggleTheme, toggleSidebar, setMobileNavOpen, setShortcutsOpen } = usePreferences();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [menu, setMenu] = useState(false);
  const dq = useDebounce(q.trim(), 300);
  const box = useRef<HTMLDivElement>(null);

  const sug = useQuery({
    queryKey: ['suggest', dq], enabled: dq.length >= 2 && open,
    queryFn: async () => (await get<{ type: string; text: string }[]>('/videos/suggest', { q: dq })).data,
  });

  useEffect(() => {
    const h = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) { setOpen(false); setMenu(false); } };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const go = (text: string) => {
    setOpen(false);
    setQ(text);
    if (text.startsWith('#')) nav(`/search?tag=${encodeURIComponent(text.slice(1))}`);
    else nav(`/search?q=${encodeURIComponent(text)}`);
  };
  const initial = (profile?.display_name ?? session?.user.email ?? '?').charAt(0).toUpperCase();

  const handleMenuClick = () => {
    if (window.innerWidth <= 820) setMobileNavOpen((v) => !v);
    else toggleSidebar();
  };

  return (
    <header className="header">
      <div className="header-inner" ref={box}>
        <div className="row" style={{ gap: 10, flexWrap: 'nowrap' }}>
          <button className="btn ghost icon-btn" aria-label="Toggle navigation" onClick={handleMenuClick}>
            <Menu size={20} />
          </button>
          <Link to="/" aria-label="NerdStream home"><Logo /></Link>
        </div>

        <form className="search" role="search" onSubmit={(e) => { e.preventDefault(); if (q.trim()) go(q.trim()); }}>
          <input
            id="nerdstream-search"
            value={q}
            onChange={(e) => { setQ(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            placeholder="Search topics, talks, #tags, channels ( / )"
            aria-label="Search"
          />
          <button type="submit" className="search-go" aria-label="Submit search">
            <Search size={17} aria-hidden="true" />
          </button>
          {open && sug.data && sug.data.length > 0 && (
            <div className="suggest" role="listbox">
              {sug.data.map((s, i) => (
                <button key={i} type="button" role="option" aria-selected="false" onClick={() => go(s.text)}>
                  <span className="badge">{s.type}</span><span>{s.text}</span>
                </button>
              ))}
            </div>
          )}
        </form>

        <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
          <button
            type="button"
            className="btn ghost icon-btn"
            aria-label="Keyboard shortcuts"
            title="Keyboard shortcuts & display (?)"
            onClick={() => setShortcutsOpen(true)}
          >
            <HelpCircle size={19} />
          </button>
          <button
            type="button"
            className="btn ghost icon-btn"
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            onClick={toggleTheme}
          >
            {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
          </button>

          {session ? (
            <div className="menu">
              <button className="avatar" aria-label="Account menu" aria-expanded={menu} onClick={() => setMenu((v) => !v)}>
                {profile?.avatar_url ? <img src={profile.avatar_url} alt="" width={36} height={36} /> : initial}
              </button>
              {menu && (
                <div className="menu-pop" onClick={() => setMenu(false)}>
                  <div style={{ padding: '8px 10px' }}><strong>{profile?.display_name ?? 'Your account'}</strong><div className="faint">{session.user.email}</div></div>
                  <Link to="/library"><BookOpen size={16} /> Library</Link>
                  <Link to="/history"><History size={16} /> Learning history</Link>
                  <Link to="/profile"><Settings size={16} /> Profile & settings</Link>
                  {profile?.is_admin && <Link to="/admin"><Shield size={16} /> Admin</Link>}
                  <button onClick={async () => { await signOut(); nav('/'); }}><LogOut size={16} /> Log out</button>
                </div>
              )}
            </div>
          ) : (
            <div className="row" style={{ gap: 8, flexWrap: 'nowrap' }}>
              <Link className="btn sm" to="/login">Log in</Link>
              <Link className="btn primary sm" to="/register">Sign up</Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
