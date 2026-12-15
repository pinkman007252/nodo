# Architecture

```
Browser (React + Vite) --HTTPS--> Express API --> Supabase (Postgres + Auth)
        |                              |
        |  Supabase JS (auth only)     +--> YouTube Data API v3 (admin discovery + refresh)
        +--> YouTube IFrame Player (playback)
```

* **Frontend** never sees the service-role key or YouTube key. It uses Supabase only to sign in, then sends the access token to the API.
* **Backend** verifies the token (`auth.getUser`), then:
  * user data goes through a *user-scoped* Supabase client, so Row Level Security enforces ownership even if a route had a bug;
  * the service-role client is used only for admin actions, role lookup and aggregate ratings.
* **Admin** = a row in `user_roles`. It is checked server-side on every `/api/admin/*` request. Nothing the client sends can change it.
* **Public catalogue** = `videos.review_status = 'approved'`, enforced by RLS and by the API reading with the anon client.
* **Recommendations** (`backend/src/services/recommend.ts`): weighted score 30/25/20/15/10. Components:
  interest (selected interests + categories you saved/watched), educational (editorial approval baseline, editorial note, featured),
  creator (average rating of the channel's curated videos; neutral without ratings), clarity (match to your learning level and language),
  feedback (average rating of the video; neutral without ratings). Already saved/completed videos are excluded, watched ones demoted,
  max 3 per category. "Why this video?" lists only signals that actually matched.
