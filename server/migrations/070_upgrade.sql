-- v0.8: scheduling windows, multi-stop errands, proximity alerts, social (replies, reactions), passkeys, partner leads.
alter table orders add column if not exists scheduled_from timestamptz;
alter table orders add column if not exists scheduled_to timestamptz;
alter table orders add column if not exists stops jsonb;
alter table orders add column if not exists alerts jsonb not null default '{}';
alter table orders add column if not exists alert_radius_m int;
create index if not exists orders_open_idx on orders(status, scheduled_from) where status in ('placed','accepted','ready','assigned','picked_up','on_the_way');
alter table users add column if not exists alert_radius_m int not null default 1000;

alter table post_comments add column if not exists parent_id uuid references post_comments(id) on delete cascade;
alter table post_comments add column if not exists likes_count int not null default 0;
create table if not exists comment_likes (
  comment_id uuid not null references post_comments(id) on delete cascade, user_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now(), primary key (comment_id, user_id)
);
alter table posts add column if not exists taps_count bigint not null default 0;

create table if not exists passkeys (
  id text primary key, user_id uuid not null references users(id) on delete cascade, public_key text not null,
  counter bigint not null default 0, transports text[] not null default '{}', device_name text,
  created_at timestamptz not null default now(), last_used_at timestamptz
);
create index if not exists passkeys_user_idx on passkeys(user_id);
create table if not exists passkey_challenges (
  id uuid primary key default gen_random_uuid(), challenge text not null, user_id uuid references users(id) on delete cascade,
  purpose text not null, expires_at timestamptz not null
);

create table if not exists partner_leads (
  id uuid primary key default gen_random_uuid(), name text not null, type text not null, area text, phone text, notes text,
  status text not null default 'new' check (status in ('new','contacted','interested','onboarded','declined')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

alter table places drop constraint if exists places_kind_check;
alter table places add constraint places_kind_check check (kind in ('estate','building','shop','school','hospital','church','market','stage','landmark','fuel','food','pharmacy','bank'));

ALTER TABLE categories DROP CONSTRAINT IF EXISTS categories_flow_type_check;
ALTER TABLE categories ADD CONSTRAINT categories_flow_type_check CHECK (flow_type IN ('shop-me','me-shop','route','at-me','multi'));
