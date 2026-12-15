import { useQuery } from '@tanstack/react-query';
import { RefreshCw } from 'lucide-react';
import { get } from '../services/api';
import type { Category, Meta, Video } from '../types';
import { VideoCard } from './VideoCard';
import { Empty, ErrorState, Pager, VideoGridSkeleton } from './ui';

export const useCategories = () => useQuery({ queryKey: ['categories'], staleTime: 300_000, queryFn: async () => (await get<Category[]>('/categories')).data });

export function VideoGrid({ videos }: { videos: Video[] }) {
  return <div className="grid">{videos.map((v) => <VideoCard key={v.id} video={v} />)}</div>;
}

export function CatalogList({ params, onPage, emptyTitle = 'No videos yet', emptyBody }: {
  params: Record<string, unknown>; onPage: (p: number) => void; emptyTitle?: string; emptyBody?: string;
}) {
  const q = useQuery({
    queryKey: ['catalog', params], placeholderData: (p) => p,
    queryFn: () => get<Video[]>('/videos/search', params),
  });
  if (q.isLoading) return <VideoGridSkeleton />;
  if (q.isError) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  const videos = q.data?.data ?? []; const meta = q.data?.meta as Meta;
  if (!videos.length) return <Empty title={emptyTitle} body={emptyBody ?? 'Try different filters or search terms.'} />;
  return <div className="stack" style={{ gap: 24 }}>
    <p className="faint" role="status">{meta.total} video{meta.total === 1 ? '' : 's'}</p>
    <VideoGrid videos={videos} />
    <Pager page={meta.page} totalPages={meta.totalPages} onChange={onPage} />
  </div>;
}

export { RefreshCw };
