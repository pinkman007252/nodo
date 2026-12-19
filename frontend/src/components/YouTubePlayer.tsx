import { useEffect, useRef } from 'react';

declare global { interface Window { YT?: any; onYouTubeIframeAPIReady?: () => void } }

let apiPromise: Promise<void> | null = null;
function loadApi(): Promise<void> {
  if (window.YT?.Player) return Promise.resolve();
  return (apiPromise ??= new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiPromise = null; reject(new Error('Could not load the YouTube player.')); };
    document.head.appendChild(s);
  }));
}

export interface PlayerHandle {
  getTime(): number;
  getDuration(): number;
  getState(): number;
  seekTo(seconds: number): void;
  play(): void;
  pause(): void;
}
interface Props {
  youtubeId: string; startSeconds?: number; autoplay?: boolean;
  onProgress?: (seconds: number) => void; onEnded?: (seconds: number) => void;
  onPlay?: (seconds: number) => void; onPause?: (seconds: number) => void;
  onReady?: () => void;
  onError?: (msg: string) => void; handleRef?: React.MutableRefObject<PlayerHandle | null>;
}

/** Official YouTube IFrame Player. Native controls, branding and ads are left untouched. */
export default function YouTubePlayer({ youtubeId, startSeconds = 0, autoplay = false, onProgress, onEnded, onPlay, onPause, onReady, onError, handleRef }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const cb = useRef({ onProgress, onEnded, onPlay, onPause, onReady, onError });
  cb.current = { onProgress, onEnded, onPlay, onPause, onReady, onError };
  const initRef = useRef({ startSeconds, autoplay });
  initRef.current = { startSeconds, autoplay };

  useEffect(() => {
    let player: any; let timer: number | undefined; let dead = false; let wasPlaying = false;
    let lastKnownTime = Math.max(0, Math.floor(initRef.current.startSeconds));
    const time = () => {
      try {
        const cur = player?.getCurrentTime?.();
        if (typeof cur === 'number' && Number.isFinite(cur) && cur >= 0) {
          lastKnownTime = Math.floor(cur);
          return lastKnownTime;
        }
      } catch { /* ignore */ }
      return lastKnownTime;
    };
    const duration = () => Math.floor(player?.getDuration?.() ?? 0);
    const state = () => Number(player?.getPlayerState?.() ?? -1);
    const seekTo = (seconds: number) => {
      try {
        lastKnownTime = Math.max(0, Math.floor(seconds));
        player?.seekTo?.(lastKnownTime, true);
      } catch { /* ignore */ }
    };
    const play = () => { try { player?.playVideo?.(); } catch { /* ignore */ } };
    const pause = () => { try { player?.pauseVideo?.(); } catch { /* ignore */ } };
    if (handleRef) handleRef.current = { getTime: time, getDuration: duration, getState: state, seekTo, play, pause };

    loadApi().then(() => {
      if (dead || !host.current) return;
      const el = document.createElement('div'); host.current.replaceChildren(el);
      const { startSeconds: initStart, autoplay: initAutoplay } = initRef.current;
      player = new window.YT.Player(el, {
        videoId: youtubeId,
        playerVars: { autoplay: initAutoplay ? 1 : 0, start: Math.floor(initStart), playsinline: 1, rel: 0, origin: window.location.origin },
        events: {
          onReady: (e: any) => {
            if (initRef.current.autoplay) {
              try { e.target?.playVideo?.(); } catch { /* ignore */ }
            }
            cb.current.onReady?.();
          },
          onStateChange: (e: any) => {
            const S = window.YT.PlayerState;
            window.clearInterval(timer);
            if (e.data === S.PLAYING) {
              wasPlaying = true;
              const t = time();
              cb.current.onPlay?.(t);
              cb.current.onProgress?.(Math.max(1, t));
              timer = window.setInterval(() => cb.current.onProgress?.(Math.max(1, time())), 4000);
            }
            if (e.data === S.PAUSED) {
              const t = time();
              if (wasPlaying) {
                wasPlaying = false;
                cb.current.onPause?.(t);
              }
              if (t > 0) cb.current.onProgress?.(t);
            }
            if (e.data === S.ENDED) {
              wasPlaying = false;
              const d = duration();
              cb.current.onEnded?.(Math.max(time(), d));
            }
          },
          onError: (e: any) => {
            const msg: Record<number, string> = {
              2: 'This video link is invalid.', 5: 'The video cannot be played in this player.',
              100: 'This video was removed or is private.', 101: 'The owner does not allow this video to be embedded.', 150: 'The owner does not allow this video to be embedded.',
            };
            cb.current.onError?.(msg[e.data] ?? 'This video is unavailable in your region or right now.');
          },
        },
      });
    }).catch((e) => cb.current.onError?.(e.message));

    return () => {
      dead = true;
      window.clearInterval(timer);
      const t = time();
      if (wasPlaying || t > 0) cb.current.onProgress?.(Math.max(1, t));
      try { player?.destroy?.(); } catch { /* ignore */ }
    };
  }, [youtubeId]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div className="player"><div ref={host} /></div>;
}
