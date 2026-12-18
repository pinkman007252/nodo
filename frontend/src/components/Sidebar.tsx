import { NavLink, Link } from 'react-router-dom';
import {
  BookOpen, Clock, Compass, Eye, Flame, History, Home as HomeIcon,
  Keyboard, Layers, NotebookPen, Shield, Sparkles, Timer, Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePreferences } from '../context/PreferencesContext';

export default function Sidebar() {
  const { session, profile } = useAuth();
  const {
    sidebarCollapsed, mobileNavOpen, setMobileNavOpen,
    useVideoFrames, toggleVideoFrames, setShortcutsOpen, localSaved,
  } = usePreferences();

  const closeMobile = () => setMobileNavOpen(false);

  return (
    <>
      {mobileNavOpen && <div className="scrim" onClick={closeMobile} aria-hidden="true" />}
      <aside
        className={`side ${sidebarCollapsed ? 'collapsed' : ''} ${mobileNavOpen ? 'open' : ''}`}
        aria-label="Primary navigation"
      >
        <nav className="side-nav" onClick={closeMobile}>
          <NavLink to="/" end><HomeIcon size={18} /><span>Home</span></NavLink>
          <Link to="/search?duration=60%2B&sort=longest"><Timer size={18} /><span>Longs (1h+)</span></Link>
          <Link to="/search?sort=recommended"><Flame size={18} /><span>Most recommended</span></Link>
          <Link to="/search?freshness=evergreen"><Sparkles size={18} /><span>Evergreen</span></Link>
          <NavLink to="/notes"><NotebookPen size={18} /><span>Notes</span></NavLink>
          <NavLink to="/study"><Users size={18} /><span>Join Study</span></NavLink>
          <NavLink to="/explore"><Compass size={18} /><span>Categories</span></NavLink>
          <NavLink to="/paths"><Layers size={18} /><span>Learning paths</span></NavLink>
          <hr className="side-sep" />
          <NavLink to="/watch-later">
            <Clock size={18} />
            <span>Watch later</span>
            {localSaved.length > 0 && <em className="side-count">{localSaved.length}</em>}
          </NavLink>
          {session && (
            <>
              <NavLink to="/library"><BookOpen size={18} /><span>Library</span></NavLink>
              <NavLink to="/history"><History size={18} /><span>History</span></NavLink>
            </>
          )}
          {profile?.is_admin && <NavLink to="/admin"><Shield size={18} /><span>Admin</span></NavLink>}
        </nav>

        <div className="side-foot">
          <button
            type="button"
            className={`side-btn ${useVideoFrames ? 'on' : ''}`}
            onClick={toggleVideoFrames}
            title="Show middle-of-video frames instead of uploader thumbnails"
          >
            <Eye size={17} />
            <span>{useVideoFrames ? 'Frames: On' : 'Anti-clickbait frames'}</span>
          </button>
          <button type="button" className="side-btn" onClick={() => { closeMobile(); setShortcutsOpen(true); }}>
            <Keyboard size={17} />
            <span>Shortcuts (?)</span>
          </button>
        </div>
      </aside>
    </>
  );
}
