-- Keep uploaded pictures in the database too: hosts with a temporary disk lose files on every redeploy.
create table if not exists upload_files (name text primary key, mime text not null, data bytea not null, created_at timestamptz not null default now());
-- who cheered a post
create table if not exists post_taps (
  post_id uuid not null references posts(id) on delete cascade, user_id uuid not null references users(id) on delete cascade,
  n int not null default 0, at timestamptz not null default now(), primary key (post_id, user_id));
-- pictures and GIFs in live chat and comments
alter table live_messages add column if not exists media_url text;
alter table post_comments add column if not exists media_url text;
