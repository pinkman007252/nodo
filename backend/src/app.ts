import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env, supabaseConfigured, useLocalCatalog, youtubeConfigured } from './config/env.js';
import { ApiError, errorHandler, notFound } from './utils/errors.js';
import videos from './routes/videos.js';
import library from './routes/library.js';
import me from './routes/me.js';
import admin from './routes/admin.js';
import study from './routes/study.js';
import { categories, paths } from './routes/catalog.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(helmet());
  const origins = env.FRONTEND_URL.split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  app.use(cors({
    origin: (origin, cb) => (!origin || origins.includes(origin) ? cb(null, true) : cb(new ApiError(403, 'cors_forbidden', 'Origin not allowed.'))),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
  }));
  app.use(express.json({ limit: '500kb' }));

  if (env.NODE_ENV !== 'test') {
    // Log method, path and status only. Never headers (tokens) or bodies (passwords).
    app.use((req, res, next) => {
      const t = Date.now();
      res.on('finish', () => console.log(`${req.method} ${req.path} ${res.statusCode} ${Date.now() - t}ms`));
      next();
    });
  }

  app.use('/api', rateLimit({ windowMs: 60_000, limit: 300, standardHeaders: true, legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many requests. Slow down.' } } }));
  app.use('/api/admin', rateLimit({ windowMs: 60_000, limit: 60, standardHeaders: true, legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many admin requests.' } } }));

  app.get('/health', (_req, res) => res.json({ status: 'ok', supabase: supabaseConfigured, youtube: youtubeConfigured, localCatalog: useLocalCatalog }));
  app.get('/api/status', (_req, res) => res.json({ data: { supabase: supabaseConfigured, youtube: youtubeConfigured, localCatalog: useLocalCatalog } }));

  app.use('/api/videos', videos);
  app.use('/api/categories', categories);
  app.use('/api/learning-paths', paths);
  app.use('/api/admin', admin);
  app.use('/api/study', study);
  app.use('/api', library);
  app.use('/api', me);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
