export type Difficulty = 'beginner' | 'intermediate' | 'advanced';
export interface Category { id: string; name: string; slug: string; description: string; thumbnail_url: string | null; video_count?: number }
export type VideoType = 'talk' | 'lecture' | 'explainer' | 'interview' | 'demo' | 'documentary' | 'commentary' | 'podcast';
export type Freshness = 'evergreen' | 'dated';
export interface Video {
  id: string; youtube_video_id: string; title: string; description: string; channel_id: string; channel_name: string;
  thumbnail_url: string | null; frame_thumbnail_url?: string | null; duration_seconds: number; language: string; difficulty: Difficulty;
  published_at: string | null; review_status: 'pending' | 'approved' | 'rejected' | 'archived';
  editorial_description: string | null; featured: boolean; category: Pick<Category, 'id' | 'name' | 'slug'> | null;
  why?: string; related?: Video[]; existing_status?: string | null;
  tags?: string[]; video_type?: VideoType; freshness?: Freshness; hn_recommenders?: number; hn_summary?: string; source_url?: string;
}
export interface Meta { page: number; pageSize: number; total: number; totalPages: number; nextPageToken?: string }
export interface Profile {
  id: string; display_name: string | null; avatar_url: string | null; preferred_language: 'en' | 'ta' | 'hi';
  learning_level: Difficulty | null; onboarded: boolean; interests: string[]; email?: string; is_admin: boolean;
}
export interface Playlist { id: string; name: string; description: string; videos: Video[]; created_at: string }
export interface HistoryItem { id: string; last_position_seconds: number; watched_at: string; completed: boolean; video: Video }
export interface Note {
  id: string;
  content: string;
  created_at: string;
  updated_at: string;
  video_id?: string;
  video?: Video;
}
export interface LearningPath {
  id: string; title: string; description: string; difficulty: Difficulty; category: Category | null; videos: Video[];
  progress: { completed_videos: string[]; started: boolean; completed: boolean } | null;
}
export interface VideoState { saved: boolean; history: { id: string; last_position_seconds: number; completed: boolean } | null; rating: number | null; playlistIds: string[] }
