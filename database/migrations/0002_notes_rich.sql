-- Optional migration to allow longer rich markdown notes in Supabase
alter table public.video_notes drop constraint if exists video_notes_content_check;
alter table public.video_notes add constraint video_notes_content_check check (char_length(content) between 1 and 20000);
