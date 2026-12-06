-- Marketing studio, promotions, broadcasts, opt-in, item media.
alter table provider_items add column if not exists media jsonb not null default '[]';
alter table users add column if not exists marketing_channels jsonb not null default '{}';  -- {push,sms,whatsapp,email: bool}
alter table users add column if not exists marketing_consent_at timestamptz;
alter table users add column if not exists marketing_consent_source text;
alter table consents add column if not exists source text;
alter table consents add column if not exists meta jsonb;
alter table ledger drop constraint if exists ledger_kind_check;
alter table ledger add constraint ledger_kind_check check (kind in ('topup','order_payment','refund','earning','reimbursement','commission','payout','adjustment','bonus','promotion','promotion_refund'));

create table if not exists promo_requests (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references providers(id) on delete cascade,      -- null = free promo created by admin
  kind text not null default 'banner' check (kind in ('banner','featured')),
  placement text not null check (placement in ('home_hero','home_mid','explore','feed')),
  title text not null, subtitle text, image_url text, cta_label text, link_url text,
  item_id uuid references provider_items(id) on delete set null,
  days int not null check (days between 1 and 90), price_per_day int not null default 0, total int not null default 0,
  paid boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  reason text, starts_at timestamptz, ends_at timestamptz, banner_id uuid references banners(id) on delete set null,
  requested_by uuid references users(id), reviewed_by uuid, reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists promo_status_idx on promo_requests(status, created_at desc);
create index if not exists promo_provider_idx on promo_requests(provider_id, created_at desc);

create table if not exists broadcasts (
  id uuid primary key default gen_random_uuid(),
  title text not null, body text not null, channel text not null check (channel in ('inapp','push','sms','whatsapp','email')),
  segment jsonb not null default '{}', audience int not null default 0, opted_in int not null default 0, excluded int not null default 0,
  sent int not null default 0, failed int not null default 0, status text not null default 'sent',
  created_by uuid, created_at timestamptz not null default now()
);
create index if not exists broadcasts_idx on broadcasts(created_at desc);

-- Help page + privacy policy note (existing pages are not otherwise overwritten by seeding).
insert into pages(slug, title, body_md, kind, requires_consent) values ('marketing-messages', 'How we use marketing messages', $md$Shughuli only sends you promotions and offers if you say yes. The box at sign-up is **unticked by default** and is optional.

**What we send.** Offers from shops, new services in your area and Shughuli news, by the channels you choose: app notification/push, SMS, WhatsApp or email.

**What we never block.** Order updates (rider assigned, on the way, delivered), receipts, security codes and support replies are not marketing. You will always get them.

**Your choices.** Go to Me > Privacy and marketing to turn any channel on or off at any time, or reply **STOP** to any marketing SMS. We record when and where you agreed or changed your mind.

**Who sees your number.** Shops never receive your phone number from a broadcast. We send the message for them and only to people who opted in.

Questions? Use Help > Contact us.$md$, 'help', false) on conflict (slug) do nothing;
update pages set body_md = body_md || $md$

## Marketing messages
We send promotional messages (app notifications, SMS, WhatsApp, email) only if you opt in. The choice is optional, unticked by default and can be changed any time under Me > Privacy and marketing or by replying STOP to an SMS. We keep a record of when, where and for which channels you agreed. Order updates and security messages are not marketing and are always sent. See the help page "How we use marketing messages".
$md$ where slug = 'privacy-policy' and body_md not like '%## Marketing messages%';
