# Database
Single source: `database/schema.sql` (identical to `migrations/0001_init.sql`). Apply it in the Supabase SQL editor.

* Videos: unique `youtube_video_id`, `duration_seconds >= 600` CHECK constraint (the database itself rejects short videos).
* Primary category is `videos.category_id`; extra categories live in `video_categories`.
* Private tables (`playlists`, `playlist_videos`, `saved_videos`, `watch_history`, `video_notes`, `ratings`, `user_interests`, `learning_path_progress`) have policies `user_id = auth.uid()`.
* `user_roles`, `content_reviews`: admin only (users can read their own role). There is no write policy for regular users.
* A trigger creates a `profiles` row on sign-up.
* Granting admin (run in the SQL editor, as the project owner):
  `insert into user_roles (user_id, role) select id, 'admin' from auth.users where email = 'you@example.com';`
