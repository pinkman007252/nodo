# Deployment
## 1. Supabase
1. Create a project. Run `database/schema.sql` in the SQL editor.
2. Authentication -> Providers: Email on. For Google, add OAuth client ID/secret (Google Cloud Console) and the callback URL Supabase shows.
3. Authentication -> URL configuration: Site URL = your frontend URL; add `https://<frontend>/**` and `http://localhost:5173/**` to redirect URLs (needed for email confirmation and password reset).
4. Grant yourself admin (see `database.md`).
5. Settings -> API: copy the URL, anon key and service-role key.
## 2. Backend on Render
New Web Service from the repo. Root directory `backend`. Build `npm install --include=dev && npm run build`. Start `npm start`. Health check path `/health`.
Env: `NODE_ENV=production`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `YOUTUBE_API_KEY`, `FRONTEND_URL=https://<your-vercel-domain>` (comma-separate extra origins). Render sets `PORT`.
## 3. Frontend on Vercel
Import the repo, root directory `frontend`, framework Vite. Env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_API_BASE_URL=https://<render-service>.onrender.com`. `vercel.json` handles SPA routing.
## 4. Verify (not done by this repo)
Sign up, finish onboarding, import a video as admin, approve it, watch it, save it, create a playlist. Do not treat the deployment as working until you have done this on the live URLs.
