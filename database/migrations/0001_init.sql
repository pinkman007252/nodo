-- NerdStream schema. Run in the Supabase SQL editor (or via the CLI as a migration).
create extension if not exists pgcrypto;

create type review_status as enum ('pending','approved','rejected','archived');
create type difficulty_level as enum ('beginner','intermediate','advanced');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  avatar_url text,
  preferred_language text not null default 'en',
  learning_level difficulty_level,
  onboarded boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table user_roles (
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('admin')),
  created_at timestamptz not null default now(),
  primary key (user_id, role)
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text not null default '',
  thumbnail_url text,
  created_at timestamptz not null default now()
);

create table videos (
  id uuid primary key default gen_random_uuid(),
  youtube_video_id text not null unique check (youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
  title text not null,
  description text not null default '',
  channel_id text not null,
  channel_name text not null,
  thumbnail_url text,
  duration_seconds integer not null check (duration_seconds >= 600),
  language text not null default 'en',
  difficulty difficulty_level not null default 'beginner',
  published_at timestamptz,
  category_id uuid references categories(id) on delete set null,
  review_status review_status not null default 'pending',
  editorial_description text,
  featured boolean not null default false,
  metadata_refreshed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index videos_status_idx on videos (review_status, published_at desc);
create index videos_category_idx on videos (category_id) where review_status = 'approved';

create table video_categories (
  video_id uuid not null references videos(id) on delete cascade,
  category_id uuid not null references categories(id) on delete cascade,
  primary key (video_id, category_id)
);

create table user_interests (
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references categories(id) on delete cascade,
  primary key (user_id, category_id)
);

create table playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  created_at timestamptz not null default now()
);
create index playlists_user_idx on playlists (user_id);

create table playlist_videos (
  playlist_id uuid not null references playlists(id) on delete cascade,
  video_id uuid not null references videos(id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (playlist_id, video_id)
);

create table saved_videos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id uuid not null references videos(id) on delete cascade,
  saved_at timestamptz not null default now(),
  unique (user_id, video_id)
);

create table watch_history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id uuid not null references videos(id) on delete cascade,
  last_position_seconds integer not null default 0 check (last_position_seconds >= 0),
  watched_at timestamptz not null default now(),
  completed boolean not null default false,
  unique (user_id, video_id)
);
create index watch_history_user_idx on watch_history (user_id, watched_at desc);

create table video_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id uuid not null references videos(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 5000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index video_notes_idx on video_notes (user_id, video_id);

create table ratings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  video_id uuid not null references videos(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  created_at timestamptz not null default now(),
  unique (user_id, video_id)
);

create table learning_paths (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  difficulty difficulty_level not null default 'beginner',
  category_id uuid references categories(id) on delete set null,
  created_at timestamptz not null default now()
);

create table learning_path_videos (
  learning_path_id uuid not null references learning_paths(id) on delete cascade,
  video_id uuid not null references videos(id) on delete cascade,
  position integer not null,
  primary key (learning_path_id, video_id)
);

create table learning_path_progress (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  learning_path_id uuid not null references learning_paths(id) on delete cascade,
  completed_videos uuid[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique (user_id, learning_path_id)
);

create table content_reviews (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references videos(id) on delete cascade,
  reviewer_id uuid references auth.users(id) on delete set null,
  status review_status not null,
  review_notes text,
  created_at timestamptz not null default now()
);

-- ---------- helpers ----------
create or replace function is_admin() returns boolean
language sql security definer stable set search_path = public as $$
  select exists (select 1 from user_roles where user_id = auth.uid() and role = 'admin');
$$;

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;
create trigger t_profiles_upd before update on profiles for each row execute function touch_updated_at();
create trigger t_videos_upd before update on videos for each row execute function touch_updated_at();
create trigger t_notes_upd before update on video_notes for each row execute function touch_updated_at();

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email,'@',1)))
  on conflict do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------- Row Level Security ----------
alter table profiles enable row level security;
alter table user_roles enable row level security;
alter table categories enable row level security;
alter table videos enable row level security;
alter table video_categories enable row level security;
alter table user_interests enable row level security;
alter table playlists enable row level security;
alter table playlist_videos enable row level security;
alter table saved_videos enable row level security;
alter table watch_history enable row level security;
alter table video_notes enable row level security;
alter table ratings enable row level security;
alter table learning_paths enable row level security;
alter table learning_path_videos enable row level security;
alter table learning_path_progress enable row level security;
alter table content_reviews enable row level security;

create policy profiles_own on profiles for all using (id = auth.uid()) with check (id = auth.uid());
create policy profiles_admin_read on profiles for select using (is_admin());
-- Roles: a user can read only their own role. Nobody can write through the API; grant admin via SQL (see docs).
create policy roles_read_own on user_roles for select using (user_id = auth.uid() or is_admin());

create policy categories_public on categories for select using (true);
create policy categories_admin on categories for all using (is_admin()) with check (is_admin());

create policy videos_public on videos for select using (review_status = 'approved' or is_admin());
create policy videos_admin on videos for all using (is_admin()) with check (is_admin());
create policy vc_public on video_categories for select
  using (exists (select 1 from videos v where v.id = video_id and v.review_status = 'approved') or is_admin());
create policy vc_admin on video_categories for all using (is_admin()) with check (is_admin());

create policy interests_own on user_interests for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy playlists_own on playlists for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy playlist_videos_own on playlist_videos for all
  using (exists (select 1 from playlists p where p.id = playlist_id and p.user_id = auth.uid()))
  with check (exists (select 1 from playlists p where p.id = playlist_id and p.user_id = auth.uid()));
create policy saved_own on saved_videos for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy history_own on watch_history for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notes_own on video_notes for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy ratings_own on ratings for all using (user_id = auth.uid()) with check (user_id = auth.uid());
-- Aggregate ratings are computed server-side with the service role.
create policy paths_public on learning_paths for select using (true);
create policy paths_admin on learning_paths for all using (is_admin()) with check (is_admin());
create policy path_videos_public on learning_path_videos for select using (true);
create policy path_videos_admin on learning_path_videos for all using (is_admin()) with check (is_admin());
create policy progress_own on learning_path_progress for all using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy reviews_admin on content_reviews for all using (is_admin()) with check (is_admin());

-- Table grants for Supabase anon/authenticated roles (RLS policies above still enforce row access).
grant usage on schema public to anon, authenticated;
grant select on public.categories, public.videos, public.video_categories, public.learning_paths, public.learning_path_videos to anon, authenticated;
grant insert, update, delete on public.categories, public.videos, public.video_categories, public.learning_paths, public.learning_path_videos to authenticated;
grant select, insert, update, delete on public.profiles, public.user_interests, public.playlists, public.playlist_videos, public.saved_videos, public.watch_history, public.video_notes, public.ratings, public.learning_path_progress, public.content_reviews to authenticated;
grant select on public.user_roles to authenticated;

-- ---------- category seed (taxonomy only; no videos) ----------
insert into categories (name, slug, description) values
 ('Technology','technology','How the tools and systems around us are built and why they work.'),
 ('Artificial Intelligence','artificial-intelligence','Machine learning, neural networks and what they can and cannot do.'),
 ('Science','science','Physics, chemistry, biology and the methods behind discovery.'),
 ('Space','space','Astronomy, spaceflight and the structure of the universe.'),
 ('History','history','Events, people and ideas that shaped the human story.'),
 ('Psychology','psychology','Research on the mind, behaviour and decision-making.'),
 ('Finance','finance','Money, markets and personal finance fundamentals.'),
 ('Programming','programming','Languages, tools and engineering practice.'),
 ('Business','business','Strategy, operations and how organisations work.'),
 ('Philosophy','philosophy','Ethics, logic and long-running questions about existence.'),
 ('Nature','nature','Ecosystems, wildlife and the living planet.'),
 ('Engineering','engineering','How things are designed, built and made reliable.')
on conflict (slug) do nothing;
