-- Places directory (estates, buildings, landmarks), richer saved addresses, new errand categories.
create table if not exists places (
  id text primary key, name text not null,
  kind text not null check (kind in ('estate','building','shop','school','hospital','church','market','stage','landmark')),
  area_id text references areas(id), parent_id text references places(id) on delete set null,
  lat double precision not null, lng double precision not null, approximate boolean not null default true,
  active boolean not null default true, created_at timestamptz not null default now()
);
create index if not exists places_area_idx on places(area_id);
create index if not exists places_name_idx on places(lower(name) text_pattern_ops);
create index if not exists places_parent_idx on places(parent_id);
alter table addresses add column if not exists building text;
alter table addresses add column if not exists unit text;
alter table addresses add column if not exists floor text;
alter table addresses add column if not exists notes text;
alter table addresses add column if not exists kind text not null default 'home';
alter table addresses add column if not exists contact_phone text;
alter table addresses add column if not exists place_id text references places(id) on delete set null;
