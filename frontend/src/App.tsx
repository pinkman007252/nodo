import { Suspense, lazy, useEffect, useRef } from 'react';
import { Link, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import ShortcutsModal from './components/ShortcutsModal';
import { AdminRoute, ProtectedRoute } from './components/Routes';
import { Empty } from './components/ui';
import { usePreferences } from './context/PreferencesContext';

const Home = lazy(() => import('./pages/Home'));
const Explore = lazy(() => import('./pages/Explore'));
const SearchPage = lazy(() => import('./pages/Search'));
const Watch = lazy(() => import('./pages/Watch'));
const NotesPage = lazy(() => import('./pages/NotesPage'));
const StudyLobby = lazy(() => import('./pages/StudyLobby'));
const StudyRoom = lazy(() => import('./pages/StudyRoom'));
const WatchLater = lazy(() => import('./pages/WatchLater'));
const Library = lazy(() => import('./pages/Library'));
const HistoryPage = lazy(() => import('./pages/HistoryPage'));
const ProfilePage = lazy(() => import('./pages/Profile'));
const Onboarding = lazy(() => import('./pages/Onboarding'));
const Paths = lazy(() => import('./pages/Paths'));
const PathDetail = lazy(() => import('./pages/PathDetail'));
const Admin = lazy(() => import('./pages/Admin'));
const Auth = lazy(() => import('./pages/Auth'));

function Shell() {
  const { sidebarCollapsed, setShortcutsOpen } = usePreferences();
  const nav = useNavigate();
  const loc = useLocation();
  const kbdIdx = useRef(-1);

  useEffect(() => {
    kbdIdx.current = -1;
    document.querySelectorAll('.kbd-focus').forEach((el) => el.classList.remove('kbd-focus'));
  }, [loc.pathname, loc.search]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable);

      if (e.key === 'Escape') {
        setShortcutsOpen(false);
        kbdIdx.current = -1;
        document.querySelectorAll('.kbd-focus').forEach((el) => el.classList.remove('kbd-focus'));
        if (typing) target.blur();
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === '/') {
        e.preventDefault();
        document.getElementById('nerdstream-search')?.focus();
      } else if (e.key === '?') {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      } else if (e.key === 'h') {
        nav('/');
      } else if (e.key === 'j' || e.key === 'k') {
        const cards = Array.from(document.querySelectorAll<HTMLElement>('.vcard, .srow'));
        if (!cards.length) return;
        e.preventDefault();
        const delta = e.key === 'j' ? 1 : -1;
        const next = kbdIdx.current < 0
          ? (delta > 0 ? 0 : cards.length - 1)
          : (kbdIdx.current + delta + cards.length) % cards.length;
        cards.forEach((c) => c.classList.remove('kbd-focus'));
        kbdIdx.current = next;
        cards[next].classList.add('kbd-focus');
        cards[next].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (e.key === 'Enter' && kbdIdx.current >= 0) {
        const cards = Array.from(document.querySelectorAll<HTMLElement>('.vcard, .srow'));
        const active = cards[kbdIdx.current];
        const link = active?.matches('a') ? (active as HTMLAnchorElement) : active?.querySelector<HTMLAnchorElement>('a');
        if (link) {
          e.preventDefault();
          link.click();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav, setShortcutsOpen]);

  return (
    <>
      <a href="#main" className="sr">Skip to content</a>
      <Header />
      <div className={`app-shell ${sidebarCollapsed ? 'collapsed' : ''}`}>
        <Sidebar />
        <main id="main" className="main-col">
          <Suspense fallback={<div className="container page"><p className="muted" role="status">Loading…</p></div>}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <ShortcutsModal />
    </>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="explore" element={<Explore />} />
        <Route path="search" element={<SearchPage />} />
        <Route path="watch/:id" element={<Watch />} />
        <Route path="notes" element={<NotesPage />} />
        <Route path="study" element={<StudyLobby />} />
        <Route path="study/:code" element={<StudyRoom />} />
        <Route path="watch-later" element={<WatchLater />} />
        <Route path="paths" element={<Paths />} />
        <Route path="paths/:id" element={<PathDetail />} />
        <Route path="login" element={<Auth mode="login" />} />
        <Route path="register" element={<Auth mode="register" />} />
        <Route path="forgot-password" element={<Auth mode="forgot" />} />
        <Route path="reset-password" element={<Auth mode="reset" />} />
        <Route element={<ProtectedRoute allowUnonboarded />}><Route path="onboarding" element={<Onboarding />} /></Route>
        <Route element={<ProtectedRoute />}>
          <Route path="library" element={<Library />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route element={<AdminRoute />}><Route path="admin" element={<Admin />} /></Route>
        <Route path="*" element={<div className="container page"><Empty title="Page not found" body="That page does not exist." action={<Link className="btn primary" to="/">Back to home</Link>} /></div>} />
      </Route>
    </Routes>
  );
}
