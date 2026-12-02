-- Admin console, social moderation and live support.
create table if not exists page_versions (
  slug text not null references pages(slug) on delete cascade, version int not null,
  title text not null, body_md text not null, kind text, created_by uuid, created_at timestamptz not null default now(),
  primary key (slug, version)
);
alter table post_reports add column if not exists resolved_by uuid;
alter table post_reports add column if not exists resolved_at timestamptz;
alter table post_reports add column if not exists resolution text;
create unique index if not exists post_reports_once_idx on post_reports(reporter_id, coalesce(post_id, '00000000-0000-0000-0000-000000000000'), coalesce(comment_id, '00000000-0000-0000-0000-000000000000'));
create index if not exists post_reports_status_idx on post_reports(status, created_at desc);
create index if not exists live_messages_idx on live_messages(live_id, id desc);
create index if not exists tickets_status_idx on tickets(status, updated_at desc);
create index if not exists ticket_messages_idx on ticket_messages(ticket_id, created_at);
create index if not exists payments_status_idx on payments(status, created_at desc);
create index if not exists ledger_kind_idx on ledger(kind, created_at desc);
create index if not exists orders_created_idx on orders(created_at desc);
create index if not exists follows_provider_idx on follows(provider_id);
alter table live_sessions add column if not exists viewers_now int not null default 0;
