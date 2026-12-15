import { createApp } from './app.js';
import { env, supabaseConfigured, youtubeConfigured } from './config/env.js';

createApp().listen(env.PORT, () => {
  console.log(`NerdStream API listening on :${env.PORT} (${env.NODE_ENV})`);
  if (!supabaseConfigured) console.warn('! Supabase is not configured: database and auth routes will return 503.');
  if (!youtubeConfigured) console.warn('! YOUTUBE_API_KEY is not set: admin YouTube discovery is disabled.');
});
