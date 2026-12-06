-- Payments & money flow: provider payment profile, escrow/direct order fields, rider vehicles, rider hours.
alter table providers add column if not exists payment jsonb not null default '{}';
alter table providers add column if not exists vehicles jsonb not null default '[]';
alter table providers add column if not exists active_vehicle_id text;
alter table providers add column if not exists online_since timestamptz;
alter table orders add column if not exists payment_mode text not null default 'platform' check (payment_mode in ('platform','direct'));
alter table orders add column if not exists items_paid_to text not null default 'platform';
alter table orders add column if not exists shop_payment_confirmed_at timestamptz;
alter table orders add column if not exists shop_payment_confirmed_by uuid;
alter table orders add column if not exists mpesa_code text;
alter table orders add column if not exists direct_paid_at timestamptz;
alter table orders add column if not exists direct_items int not null default 0;
alter table orders add column if not exists pickup_code text;
alter table orders add column if not exists pickup_confirmed_at timestamptz;
alter table orders add column if not exists items_released_at timestamptz;
alter table orders add column if not exists released_items int not null default 0;
alter table orders add column if not exists vehicle_snap jsonb;
alter table payments drop constraint if exists payments_purpose_check;
alter table payments add constraint payments_purpose_check check (purpose in ('order','wallet_topup','promotion','budget_topup','test'));
alter table payouts add column if not exists source text not null default 'request';
alter table payouts add column if not exists b2c_conversation_id text;
alter table payouts add column if not exists wallet_debited boolean not null default false;
-- online time log for rider cost reports
create table if not exists rider_sessions (
  id bigserial primary key, provider_id uuid not null references providers(id) on delete cascade,
  vehicle jsonb, started_at timestamptz not null default now(), ended_at timestamptz
);
create index if not exists rider_sessions_idx on rider_sessions(provider_id, started_at desc);
