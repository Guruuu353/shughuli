-- Orders/dispatch support: one live return leg per laundry order, faster rider/job lookups, payout holds.
create unique index if not exists orders_one_return_idx on orders(parent_id) where leg = 'return' and status <> 'cancelled' and parent_id is not null;
create index if not exists orders_provider_status_idx on orders(provider_id, status);
create index if not exists orders_rider_status_idx on orders(rider_id, status);
create index if not exists providers_dispatch_idx on providers(type, online) where status = 'approved';
create index if not exists payouts_user_idx on payouts(user_id, requested_at desc);
create index if not exists reviews_order_idx on reviews(order_id);
