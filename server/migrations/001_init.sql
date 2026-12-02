-- Shughuli core schema. Money = integer KES. Times = timestamptz. IDs: uuid unless noted.
-- Apply with: npm run migrate (tracks files in schema_migrations). New changes = new numbered file.

create table areas (
  id text primary key, name text not null, zone text, lat double precision not null, lng double precision not null,
  active boolean not null default true, sort int not null default 0
);
create table categories (
  id text primary key, name text not null, name_sw text, emoji text, kind text not null check (kind in ('errand','service')),
  flow_type text not null check (flow_type in ('shop-me','me-shop','route','at-me')),
  default_mode text not null default 'boda', provider_types text[] not null default '{}',
  active boolean not null default true, sort int not null default 0
);
create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now(), updated_by uuid);
create table pages (
  slug text primary key, title text not null, body_md text not null, version int not null default 1,
  kind text not null default 'legal' check (kind in ('legal','help','info')),
  requires_consent boolean not null default false, published boolean not null default true,
  updated_at timestamptz not null default now(), updated_by uuid
);

create table users (
  id uuid primary key default gen_random_uuid(),
  name text not null, phone text not null unique, email text unique, password_hash text not null,
  roles text[] not null default '{customer}',
  status text not null default 'active' check (status in ('active','suspended','deleted')),
  avatar_url text, lang text not null default 'en', area_id text references areas(id),
  phone_verified boolean not null default false, marketing_opt_in boolean not null default false,
  terms_version int, location_consent boolean not null default false,
  last_lat double precision, last_lng double precision, last_location_at timestamptz,
  wallet_balance bigint not null default 0,
  deletion_requested_at timestamptz, last_login_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index users_created_idx on users(created_at desc);
create table otp_codes (
  id uuid primary key default gen_random_uuid(), identifier text not null, purpose text not null,
  code_hash text not null, expires_at timestamptz not null, attempts int not null default 0,
  used_at timestamptz, created_at timestamptz not null default now()
);
create index otp_lookup_idx on otp_codes(identifier, purpose, created_at desc);
create table addresses (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
  label text not null, area_id text references areas(id), lat double precision not null, lng double precision not null,
  landmark text, is_default boolean not null default false, created_at timestamptz not null default now()
);
create index addresses_user_idx on addresses(user_id);
create table consents (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
  doc_slug text not null, version int not null, accepted_at timestamptz not null default now(), ip text
);
create index consents_user_idx on consents(user_id);

create table stations (
  id uuid primary key default gen_random_uuid(), name text not null, area_id text references areas(id), address text,
  lat double precision not null, lng double precision not null, type text not null default 'hub',
  hours text, services text[] not null default '{}', partner_user_id uuid references users(id),
  active boolean not null default true, created_at timestamptz not null default now()
);

create table providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references users(id) on delete cascade,
  type text not null check (type in ('shop','laundry','service','rider','mover')),
  business_name text not null, description text, phone text, whatsapp text, email text,
  categories text[] not null default '{}',
  area_id text references areas(id), address text, landmark text, lat double precision, lng double precision,
  service_radius_km numeric(5,1) not null default 10,
  hours jsonb not null default '{}',            -- {mon:{open:"07:00",close:"20:00",closed:false}, ...}
  logo_url text, cover_url text, gallery jsonb not null default '[]',
  vehicle jsonb not null default '{}',          -- riders/movers: {modes:["boda"],plate,makeModel,color,capacityKg,licenceNo}
  documents jsonb not null default '{}',        -- {idNumber,kraPin,permitNo,licenceNo,idFrontUrl,idBackUrl,selfieUrl,permitUrl,...}
  details jsonb not null default '{}',          -- type-specific answers (e.g. laundry turnaround, delivery policy)
  payout jsonb not null default '{}',           -- {method:"mpesa",phone,accountName}
  status text not null default 'draft' check (status in ('draft','pending','approved','rejected','suspended')),
  rejection_reason text,
  tier text not null default 'starter' check (tier in ('starter','pro','business')),
  verified boolean not null default false, online boolean not null default false,
  accepting_orders boolean not null default true,
  rating_avg numeric(3,2) not null default 0, rating_count int not null default 0, jobs_done int not null default 0,
  from_price int,
  last_lat double precision, last_lng double precision, last_ping_at timestamptz,
  submitted_at timestamptz, approved_at timestamptz, approved_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index providers_status_idx on providers(status, type);
create index providers_cats_idx on providers using gin(categories);

create table provider_items (
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references providers(id) on delete cascade,
  category_id text references categories(id), group_name text, name text not null, unit text, price int, -- null = "ask / variable"
  description text, image_url text, available boolean not null default true, featured boolean not null default false,
  sort int not null default 0, sales_count int not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index items_provider_idx on provider_items(provider_id);
create index items_sales_idx on provider_items(sales_count desc);
create index items_new_idx on provider_items(created_at desc);

create table orders (
  id text primary key,                          -- e.g. SH7K2QX
  customer_id uuid not null references users(id),
  category_id text not null references categories(id),
  leg text not null default 'out' check (leg in ('out','return')),
  parent_id text references orders(id),
  provider_id uuid references providers(id),    -- shop / laundry / service provider (null = customer typed their own place)
  rider_id uuid references providers(id),       -- assigned runner (provider row of type rider/mover)
  mode text not null,
  status text not null default 'pending_payment'
    check (status in ('pending_payment','placed','accepted','picking','enroute','delivered','cancelled')),
  provider_status text check (provider_status in ('pending','accepted','rejected','ready')),
  shop jsonb,                                   -- {id?,name,areaId,lat,lng,custom}
  pickup jsonb not null, dropoff jsonb not null, -- {name,lat,lng,landmark,areaId}
  lines jsonb not null default '[]', extras jsonb not null default '[]',
  items_total int not null default 0,
  notes text, ride_notes text, subs text,
  when_day text not null default 'asap', when_slot text, rush boolean not null default false,
  quote jsonb not null, total int not null,
  pay_method text not null check (pay_method in ('mpesa','wallet','cash')),
  pay_status text not null default 'pending' check (pay_status in ('pending','paid','failed','refunded','cod')),
  handover_code text not null,
  laundry jsonb,                                -- {speed,returnMode,returnTo,stage,readyAt,returnOrderId}
  actual_items_total int, receipt_url text, proof_url text,
  platform_fee int not null default 0, rider_earning int not null default 0, provider_earning int not null default 0,
  route_km numeric(6,1),
  cancel_reason text, cancelled_by uuid,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  accepted_at timestamptz, picked_at timestamptz, enroute_at timestamptz, delivered_at timestamptz, cancelled_at timestamptz
);
create index orders_customer_idx on orders(customer_id, created_at desc);
create index orders_provider_idx on orders(provider_id, created_at desc);
create index orders_rider_idx on orders(rider_id, created_at desc);
create index orders_status_idx on orders(status, created_at desc);
create table order_events (
  id bigserial primary key, order_id text not null references orders(id) on delete cascade,
  status text not null, at timestamptz not null default now(), lat double precision, lng double precision,
  actor_id uuid, note text
);
create index order_events_idx on order_events(order_id, at);
create table rider_pings (
  id bigserial primary key, provider_id uuid not null references providers(id) on delete cascade,
  order_id text references orders(id) on delete set null,
  lat double precision not null, lng double precision not null, heading real, speed real, accuracy real,
  at timestamptz not null default now()
);
create index rider_pings_idx on rider_pings(provider_id, at desc);
create index rider_pings_order_idx on rider_pings(order_id, at);
create table location_logs (                    -- consented customer/user locations (retained 90 days)
  id bigserial primary key, user_id uuid not null references users(id) on delete cascade,
  lat double precision not null, lng double precision not null, accuracy real, source text not null default 'app',
  at timestamptz not null default now()
);
create index location_logs_idx on location_logs(user_id, at desc);

create table payments (
  id uuid primary key default gen_random_uuid(),
  order_id text references orders(id), user_id uuid not null references users(id),
  purpose text not null check (purpose in ('order','wallet_topup','promotion','budget_topup')),
  method text not null check (method in ('mpesa','wallet','cash')),
  amount int not null,
  status text not null default 'initiated' check (status in ('initiated','pending','success','failed','cancelled','refunded')),
  phone text, mpesa_checkout_id text unique, mpesa_merchant_request_id text, mpesa_receipt text,
  result_code int, result_desc text, raw jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index payments_user_idx on payments(user_id, created_at desc);
create index payments_order_idx on payments(order_id);
create table ledger (                           -- every wallet movement; amount signed (+credit / -debit)
  id bigserial primary key, user_id uuid not null references users(id),
  kind text not null check (kind in ('topup','order_payment','refund','earning','reimbursement','commission','payout','adjustment','bonus')),
  amount bigint not null, balance_after bigint not null,
  order_id text references orders(id), payment_id uuid references payments(id), note text,
  created_at timestamptz not null default now()
);
create index ledger_user_idx on ledger(user_id, created_at desc);
create table payouts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id), provider_id uuid references providers(id),
  amount int not null, method jsonb not null default '{}',
  status text not null default 'requested' check (status in ('requested','approved','paid','rejected')),
  requested_at timestamptz not null default now(), processed_by uuid, processed_at timestamptz, mpesa_ref text, note text
);
create index payouts_status_idx on payouts(status, requested_at desc);

create table reviews (
  id uuid primary key default gen_random_uuid(), order_id text not null references orders(id) on delete cascade,
  author_id uuid not null references users(id), target_type text not null check (target_type in ('provider','rider')),
  provider_id uuid not null references providers(id) on delete cascade,
  rating int not null check (rating between 1 and 5), comment text, reply text, replied_at timestamptz,
  status text not null default 'visible' check (status in ('visible','hidden')),
  created_at timestamptz not null default now(), unique (order_id, author_id, target_type)
);
create index reviews_provider_idx on reviews(provider_id, created_at desc);

create table posts (
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references providers(id) on delete cascade,
  type text not null check (type in ('video','offer','tip','update','live')),
  text text not null default '', media_url text, poster_url text, duration_s int,
  category_id text references categories(id), item_id uuid references provider_items(id) on delete set null,
  offer_price int, expires_at timestamptz,
  likes_count int not null default 0, comments_count int not null default 0, shares_count int not null default 0, views_count int not null default 0,
  status text not null default 'active' check (status in ('active','hidden','removed')), pinned boolean not null default false,
  created_at timestamptz not null default now()
);
create index posts_feed_idx on posts(status, created_at desc);
create index posts_provider_idx on posts(provider_id, created_at desc);
create table post_likes (post_id uuid not null references posts(id) on delete cascade, user_id uuid not null references users(id) on delete cascade, created_at timestamptz not null default now(), primary key (post_id, user_id));
create table post_comments (
  id uuid primary key default gen_random_uuid(), post_id uuid not null references posts(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade, text text not null,
  status text not null default 'visible' check (status in ('visible','hidden')), created_at timestamptz not null default now()
);
create index post_comments_idx on post_comments(post_id, created_at);
create table post_reports (
  id uuid primary key default gen_random_uuid(), post_id uuid references posts(id) on delete cascade, comment_id uuid references post_comments(id) on delete cascade,
  reporter_id uuid not null references users(id) on delete cascade, reason text not null,
  status text not null default 'open' check (status in ('open','actioned','dismissed')), created_at timestamptz not null default now()
);
create table follows (user_id uuid not null references users(id) on delete cascade, provider_id uuid not null references providers(id) on delete cascade, created_at timestamptz not null default now(), primary key (user_id, provider_id));
create table live_sessions (
  id uuid primary key default gen_random_uuid(), provider_id uuid not null references providers(id) on delete cascade,
  title text not null, transport text not null default 'webrtc' check (transport in ('webrtc','embed')), embed_url text,
  status text not null default 'live' check (status in ('scheduled','live','ended')),
  product_ids uuid[] not null default '{}',
  started_at timestamptz, ended_at timestamptz, peak_viewers int not null default 0, likes_count int not null default 0,
  created_at timestamptz not null default now()
);
create index live_status_idx on live_sessions(status, started_at desc);
create table live_messages (
  id bigserial primary key, live_id uuid not null references live_sessions(id) on delete cascade,
  user_id uuid references users(id) on delete set null, name text not null, text text not null, at timestamptz not null default now()
);

create table banners (
  id uuid primary key default gen_random_uuid(), provider_id uuid references providers(id) on delete set null,
  title text not null, subtitle text, image_url text, bg text default 'linear-gradient(135deg,#0B6B4B,#064230)',
  cta_label text, link_url text,
  placement text not null check (placement in ('home_hero','home_mid','explore','feed','checkout')),
  area_ids text[] not null default '{}', category_ids text[] not null default '{}',
  starts_at timestamptz, ends_at timestamptz, sort int not null default 0,
  status text not null default 'active' check (status in ('draft','pending','active','paused','ended','rejected')),
  price_paid int not null default 0, created_by uuid, created_at timestamptz not null default now()
);
create index banners_idx on banners(placement, status);
create table banner_stats (banner_id uuid not null references banners(id) on delete cascade, day date not null, impressions int not null default 0, clicks int not null default 0, primary key (banner_id, day));

create table notifications (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
  type text not null, title text not null, body text, data jsonb not null default '{}', read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_idx on notifications(user_id, created_at desc);
create table push_subscriptions (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
  endpoint text not null unique, p256dh text not null, auth text not null, created_at timestamptz not null default now()
);
create table tickets (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references users(id) on delete cascade,
  order_id text references orders(id), subject text not null,
  status text not null default 'open' check (status in ('open','pending','resolved','closed')),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  assigned_to uuid references users(id), created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table ticket_messages (
  id uuid primary key default gen_random_uuid(), ticket_id uuid not null references tickets(id) on delete cascade,
  author_id uuid not null references users(id), is_staff boolean not null default false, body text not null, attachment_url text,
  created_at timestamptz not null default now()
);
create table audit_logs (
  id bigserial primary key, at timestamptz not null default now(),
  actor_id uuid, actor_name text, actor_role text, action text not null, entity text, entity_id text,
  meta jsonb not null default '{}', ip text, user_agent text, lat double precision, lng double precision
);
create index audit_at_idx on audit_logs(at desc);
create index audit_actor_idx on audit_logs(actor_id, at desc);
create index audit_action_idx on audit_logs(action, at desc);
