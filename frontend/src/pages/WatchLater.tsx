import { Link } from 'react-router-dom';
import { Trash2 } from 'lucide-react';
import { usePreferences } from '../context/PreferencesContext';
import { VideoGrid } from '../components/Catalog';
import { Empty } from '../components/ui';
import { formatDate, formatDuration } from '../utils';

export default function WatchLater() {
  const { localSaved, localHistory, removeLocalHistory, thumbFor } = usePreferences();

  return (
    <div className="container page">
      <section className="hero">
        <h1>Watch later</h1>
        <p className="muted">Saved locally in this browser for distraction-free viewing.</p>
      </section>

      {localSaved.length ? (
        <VideoGrid videos={localSaved} />
      ) : (
        <Empty
          title="Your Watch later queue is empty"
          body="Click the clock icon on any video card or watch page to save talks for later."
          action={<Link className="btn primary" to="/">Browse talks</Link>}
        />
      )}

      {localHistory.length > 0 && (
        <section className="stack" style={{ gap: 14 }}>
          <h2>Recently watched</h2>
          <div className="stack" style={{ gap: 10 }}>
            {localHistory.map((h) => {
              const thumb = thumbFor(h.video);
              return (
                <div key={h.video.id} className="panel row between" style={{ padding: 12 }}>
                  <Link to={`/watch/${h.video.id}`} className="row" style={{ flexWrap: 'nowrap', flex: 1, minWidth: 0 }}>
                    {thumb && <img src={thumb} alt="" loading="lazy" style={{ width: 128, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 8 }} />}
                    <div style={{ minWidth: 0 }}>
                      <h3>{h.video.title}</h3>
                      <p className="muted" style={{ fontSize: 13 }}>{h.video.channel_name}</p>
                      <p className="faint">
                        {formatDate(h.watchedAt)} · {formatDuration(h.video.duration_seconds)}
                        {h.completed && <> · <span className="badge ok">Completed</span></>}
                      </p>
                    </div>
                  </Link>
                  <button
                    className="btn sm ghost"
                    aria-label={`Remove ${h.video.title} from history`}
                    onClick={() => removeLocalHistory(h.video.id)}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
