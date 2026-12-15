import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Video } from '../types';

export type Theme = 'dark' | 'light';
export interface LocalHistoryEntry {
  video: Video;
  watchedAt: string;
  completed: boolean;
}

interface PrefsCtx {
  theme: Theme;
  toggleTheme: () => void;
  useVideoFrames: boolean;
  toggleVideoFrames: () => void;
  sidebarCollapsed: boolean;
  toggleSidebar: () => void;
  mobileNavOpen: boolean;
  setMobileNavOpen: (v: boolean | ((prev: boolean) => boolean)) => void;
  shortcutsOpen: boolean;
  setShortcutsOpen: (v: boolean | ((prev: boolean) => boolean)) => void;
  localSaved: Video[];
  isLocalSaved: (videoId: string) => boolean;
  toggleLocalSave: (video: Video) => void;
  localHistory: LocalHistoryEntry[];
  recordLocalWatch: (video: Video, completed?: boolean) => void;
  isLocalCompleted: (videoId: string) => boolean;
  removeLocalHistory: (videoId: string) => void;
  thumbFor: (video: Pick<Video, 'youtube_video_id' | 'thumbnail_url' | 'frame_thumbnail_url'>) => string | null;
}

const Ctx = createContext<PrefsCtx | null>(null);

const readJson = <T,>(key: string, fallback: T, legacyKey?: string): T => {
  try {
    const raw = localStorage.getItem(key) ?? (legacyKey ? localStorage.getItem(legacyKey) : null);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readJson<Theme | null>('nerdstream:theme', null, 'nodo:theme');
    if (saved === 'light' || saved === 'dark') return saved;
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  });
  const [useVideoFrames, setUseVideoFrames] = useState<boolean>(() => readJson('nerdstream:frames', false, 'nodo:frames'));
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => readJson('nerdstream:sideCollapsed', false, 'nodo:sideCollapsed'));
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [localSaved, setLocalSaved] = useState<Video[]>(() => readJson('nerdstream:watchLater', [], 'nodo:watchLater'));
  const [localHistory, setLocalHistory] = useState<LocalHistoryEntry[]>(() => readJson('nerdstream:localHistory', [], 'nodo:localHistory'));

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('nerdstream:theme', JSON.stringify(theme));
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('nerdstream:frames', JSON.stringify(useVideoFrames));
  }, [useVideoFrames]);

  useEffect(() => {
    localStorage.setItem('nerdstream:sideCollapsed', JSON.stringify(sidebarCollapsed));
  }, [sidebarCollapsed]);

  useEffect(() => {
    localStorage.setItem('nerdstream:watchLater', JSON.stringify(localSaved));
  }, [localSaved]);

  useEffect(() => {
    localStorage.setItem('nerdstream:localHistory', JSON.stringify(localHistory));
  }, [localHistory]);

  const value = useMemo<PrefsCtx>(() => ({
    theme,
    toggleTheme: () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    useVideoFrames,
    toggleVideoFrames: () => setUseVideoFrames((v) => !v),
    sidebarCollapsed,
    toggleSidebar: () => setSidebarCollapsed((v) => !v),
    mobileNavOpen,
    setMobileNavOpen,
    shortcutsOpen,
    setShortcutsOpen,
    localSaved,
    isLocalSaved: (videoId) => localSaved.some((v) => v.id === videoId),
    toggleLocalSave: (video) => setLocalSaved((prev) =>
      prev.some((v) => v.id === video.id) ? prev.filter((v) => v.id !== video.id) : [video, ...prev],
    ),
    localHistory,
    recordLocalWatch: (video, completed) => setLocalHistory((prev) => {
      const existing = prev.find((h) => h.video.id === video.id);
      const nextCompleted = completed ?? existing?.completed ?? false;
      const entry: LocalHistoryEntry = { video, watchedAt: new Date().toISOString(), completed: nextCompleted };
      return [entry, ...prev.filter((h) => h.video.id !== video.id)].slice(0, 60);
    }),
    isLocalCompleted: (videoId) => localHistory.some((h) => h.video.id === videoId && h.completed),
    removeLocalHistory: (videoId) => setLocalHistory((prev) => prev.filter((h) => h.video.id !== videoId)),
    thumbFor: (video) => {
      if (useVideoFrames) {
        return video.frame_thumbnail_url ?? `https://i.ytimg.com/vi/${video.youtube_video_id}/hq2.jpg`;
      }
      return video.thumbnail_url ?? `https://i.ytimg.com/vi/${video.youtube_video_id}/hqdefault.jpg`;
    },
  }), [theme, useVideoFrames, sidebarCollapsed, mobileNavOpen, shortcutsOpen, localSaved, localHistory]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const usePreferences = () => {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePreferences must be used inside PreferencesProvider');
  return c;
};
