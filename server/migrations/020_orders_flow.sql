-- Orders flow: richer status machine, per-order timestamps, handover attempt limiting, rider cash tracking.
alter table orders drop constraint if exists orders_status_check;
alter table orders add constraint orders_status_check check (status in
  ('pending_payment','placed','accepted','preparing','ready','assigned','picked_up','on_the_way','picking','enroute','delivered','cancelled'));
alter table orders add column if not exists ready_at timestamptz;
alter table orders add column if not exists assigned_at timestamptz;
alter table orders add column if not exists code_attempts int not null default 0;
alter table orders add column if not exists cash_collected int not null default 0;
create index if not exists orders_dispatch_idx on orders(created_at) where status = 'ready' and rider_id is null;

-- Cash-on-delivery orders: the rider collects cash and owes it to the platform until an admin settles it.
create table if not exists rider_cash (
  id bigserial primary key,
  order_id text not null unique references orders(id) on delete cascade,
  provider_id uuid not null references providers(id),
  user_id uuid not null references users(id),
  amount int not null,
  status text not null default 'owing' check (status in ('owing','settled')),
  settled_at timestamptz, settled_by uuid, note text,
  created_at timestamptz not null default now()
);
create index if not exists rider_cash_user_idx on rider_cash(user_id, status);
