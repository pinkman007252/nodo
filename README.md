# NODO (Nodopamine)
*Less scrolling. More thinking.* A long-form knowledge video discovery platform. Editors approve YouTube videos (10 minutes or longer); people discover, save, take notes and follow learning paths. Playback uses the official YouTube player.

## Layout
`frontend/` React + TypeScript + Vite, TanStack Query, React Router · `backend/` Express + TypeScript + Zod · `database/` schema with RLS · `docs/`

## Local setup
1. Create a Supabase project and run `database/schema.sql` (SQL editor).
2. `cp .env.example backend/.env` and `frontend/.env`, then fill in the values for each (see the file's two sections).
3. `cd backend && npm install && npm run dev` (port 4000) · `cd frontend && npm install && npm run dev` (port 5173).
4. Sign up in the app, then make yourself admin: see `docs/database.md`.
5. In **Admin -> Find on YouTube** (needs `YOUTUBE_API_KEY`) or by pasting a URL, import videos, review them, approve them. The public catalogue stays empty until you do; NODO ships no fake videos.

## Tests
`cd backend && npm test` · `cd frontend && npm test` · type checks: `npm run typecheck` in each.
Covered: ISO duration parsing and the 10-minute rule, video eligibility (private/live/short/malformed), recommendation ranking and honest reasons, auth required on protected routes, admin authorization (role hints from the client are ignored), input validation, CORS, route guards in the UI.
**Not covered by automated tests:** anything that needs a live Supabase or YouTube (RLS policies, real queries, real search), and browser-level end-to-end flows. Verify those manually after setup.

## Docs
`docs/architecture.md`, `database.md`, `api-documentation.md`, `youtube-integration.md`, `deployment.md`

## Known limitations
* RLS policies and DB-backed routes were written carefully but have **not been run against a real Supabase project** here. Run through the manual checklist in `docs/deployment.md` first.
* The UI has not been checked in a real browser or on phones; it is responsive by construction (CSS grid, breakpoints) but needs a visual pass.
* "Relevance" sort = featured first, then newest, among text matches (no ranked full-text search yet).
* Admin "Reports" and "Platform settings" sections are not built (no fake placeholders were added). Admin user management is read-only; roles are granted in SQL.
* Metadata refresh is a manual admin action; scheduling is up to you.
* Language support is the three requested (EN/TA/HI) for UI preferences; the interface text itself is English only.
* AI-assisted classification is not implemented (manual approval only, as specified). The approval flow is the integration point.
* Google sign-in works only after you configure the provider in Supabase.
* The pass-through of "completion": finishing playback (YouTube `ENDED` event) or clicking *Mark as completed* marks a video done. Opening the page never does.

## Next steps
Run the manual checklist; add Playwright E2E tests; add ranked search (Postgres `tsvector`); scheduled metadata refresh; learning-path editing UI; reports for moderation.
