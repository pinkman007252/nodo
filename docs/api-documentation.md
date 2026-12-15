# API
All responses: `{ "data": ..., "meta"?: {...} }` or `{ "error": { "code", "message", "details"? } }`. Auth: `Authorization: Bearer <supabase access token>`.
Pagination: `page`, `pageSize` (max 24). `GET /health` is unauthenticated.

| Area | Endpoints |
|---|---|
| Public | `GET /api/videos`, `/videos/search` (q, category slug, duration 10-20/20-40/40-60/60+, difficulty, language, sort), `/videos/suggest?q=`, `/videos/featured`, `/videos/:id`, `/categories`, `/categories/:id/videos`, `/learning-paths`, `/learning-paths/:id` |
| Auth | `GET /videos/recommended?refresh=true`, `GET/PUT /profile`, `POST /auth/profile`, `GET /me/stats` |
| Library | `GET/POST /library/saved`, `DELETE /library/saved/:videoId`, `GET/POST /history`, `DELETE /history/:id` |
| Playlists | `GET/POST /playlists`, `GET/PATCH/DELETE /playlists/:id`, `POST /playlists/:id/videos`, `DELETE /playlists/:id/videos/:videoId` |
| Per video | `GET/POST /videos/:id/notes`, `PATCH/DELETE /notes/:id`, `PUT /videos/:id/rating`, `GET /videos/:id/state` |
| Paths | `POST /learning-paths/:id/start`, `POST /learning-paths/:id/progress` |
| Admin | `GET /admin/dashboard`, `/admin/videos?status=`, `/admin/videos/pending`, `/admin/youtube/search`, `POST /admin/videos/import|approve|reject|archive|refresh`, `POST/PATCH /admin/categories`, `POST/DELETE /admin/learning-paths`, `GET /admin/users` |

Rate limits: 300 req/min/IP on `/api`, 60 req/min on `/api/admin`.
