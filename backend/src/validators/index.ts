import { z } from 'zod';

export const uuid = z.string().uuid();
export const idParam = z.object({ id: uuid });
export const videoIdParam = z.object({ id: z.union([uuid, z.string().regex(/^yt-[A-Za-z0-9_-]{11}$/)]) });
export const difficulty = z.enum(['beginner', 'intermediate', 'advanced']);
export const language = z.enum(['en', 'ta', 'hi']);

export const pagination = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(24).default(12),
});

export const videoListQuery = pagination.extend({
  q: z.string().trim().max(100).optional(),
  category: z.string().trim().max(60).optional(),
  difficulty: difficulty.optional(),
  language: z.string().length(2).optional(),
  duration: z.enum(['10-20', '20-40', '40-60', '60+']).optional(),
  type: z.enum(['talk', 'lecture', 'explainer', 'interview', 'demo', 'documentary', 'commentary', 'podcast']).optional(),
  freshness: z.enum(['evergreen', 'dated']).optional(),
  tag: z.string().trim().max(60).optional(),
  sort: z.enum(['relevance', 'newest', 'recommended', 'longest']).default('relevance'),
});

export const profileBody = z.object({
  display_name: z.string().trim().min(1).max(60).optional(),
  avatar_url: z.string().url().max(500).nullable().optional(),
  preferred_language: language.optional(),
  learning_level: difficulty.nullable().optional(),
  onboarded: z.boolean().optional(),
  interests: z.array(uuid).max(30).optional(),
});

export const playlistBody = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(500).default(''),
});
export const playlistPatch = playlistBody.partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
export const videoRef = z.object({ videoId: uuid });
export const historyBody = z.object({
  videoId: uuid,
  positionSeconds: z.number().int().min(0).max(86400).default(0),
  completed: z.boolean().optional(),
});
export const noteBody = z.object({ content: z.string().trim().min(1).max(20000) });
export const ratingBody = z.object({ rating: z.number().int().min(1).max(5) });
export const pathProgressBody = z.object({ videoId: uuid, completed: z.boolean().default(true) });

export const approveBody = z.object({
  videoId: uuid,
  categoryIds: z.array(uuid).min(1).max(5),
  difficulty,
  language: z.string().length(2).default('en'),
  editorialDescription: z.string().trim().max(1000).optional(),
  featured: z.boolean().default(false),
});
export const reviewBody = z.object({ videoId: uuid, notes: z.string().trim().max(1000).optional() });
export const importBody = z.object({ input: z.string().trim().min(11).max(300) });
export const categoryBody = z.object({
  name: z.string().trim().min(2).max(50),
  description: z.string().trim().max(300).default(''),
  thumbnail_url: z.string().url().optional(),
});
export const pathBody = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(1000).default(''),
  difficulty,
  categoryId: uuid.optional(),
  videoIds: z.array(uuid).min(2).max(30),
});
export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
