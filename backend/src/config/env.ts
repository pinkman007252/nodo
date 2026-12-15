import 'dotenv/config';
import { z } from 'zod';

const schema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SUPABASE_URL: z.string().default(''),
  SUPABASE_ANON_KEY: z.string().default(''),
  SUPABASE_SERVICE_ROLE_KEY: z.string().default(''),
  YOUTUBE_API_KEY: z.string().default(''),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
});

export const env = schema.parse(process.env);
export const supabaseConfigured = Boolean(
  env.SUPABASE_URL && env.SUPABASE_ANON_KEY && env.SUPABASE_SERVICE_ROLE_KEY,
);
export const youtubeConfigured = Boolean(env.YOUTUBE_API_KEY);
export const useLocalCatalog = !supabaseConfigured && env.NODE_ENV !== 'test';

if (env.NODE_ENV === 'production' && !supabaseConfigured) {
  throw new Error('Supabase environment variables are required in production.');
}
