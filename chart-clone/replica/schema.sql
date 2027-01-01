-- First migration for the charting clone. Postgres 15+ on Supabase.
-- Times are timestamptz (UTC). Prices are numeric(20,8), never float.
-- Owner tables use row level security. Plan limits are enforced in the
-- server layer (see architecture.md), not here, so they can change without a migration.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Accounts and billing
-- ---------------------------------------------------------------------------

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text check (display_name is null or char_length(display_name) <= 80),
  timezone text not null default 'UTC',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table subscriptions (
  user_id uuid primary key references profiles(id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'plus', 'pro', 'ultimate')),
  status text not null default 'active' check (status in ('active', 'past_due', 'canceled')),
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  current_period_end timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Stripe retries webhooks. Inserting the event id first makes processing idempotent.
create table stripe_events (
  id text primary key,
  type text not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------------------------------------------------------------------------
-- Market data (public or user-uploaded, delayed only)
-- ---------------------------------------------------------------------------

create table symbols (
  id uuid primary key default gen_random_uuid(),
  ticker text not null check (char_length(ticker) between 1 and 32),
  exchange text not null,
  kind text not null check (kind in ('stock', 'etf', 'crypto', 'forex')),
  currency text not null check (char_length(currency) = 3),
  name text,
  source text not null default 'csv' check (source in ('csv', 'public')),
  created_at timestamptz not null default now(),
  unique (exchange, ticker)
);

-- Bars: the natural key is the primary key, so no surrogate id.
-- Partition by symbol or move to TimescaleDB if this grows past ~100M rows.
create table bars (
  symbol_id uuid not null references symbols(id) on delete cascade,
  interval text not null check (interval in ('1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M')),
  ts timestamptz not null,
  open numeric(20, 8) not null,
  high numeric(20, 8) not null,
  low numeric(20, 8) not null,
  close numeric(20, 8) not null,
  volume numeric(28, 8) not null default 0 check (volume >= 0),
  primary key (symbol_id, interval, ts),
  check (high >= low),
  check (open between low and high),
  check (close between low and high)
);

create table csv_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  symbol_id uuid references symbols(id) on delete set null,
  storage_path text not null,
  filename text not null check (char_length(filename) <= 255),
  status text not null default 'pending' check (status in ('pending', 'processing', 'done', 'failed')),
  rows_loaded integer not null default 0 check (rows_loaded >= 0),
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on csv_imports (user_id, created_at desc);
create index on csv_imports (symbol_id);

-- ---------------------------------------------------------------------------
-- Layouts, panes, indicators, drawings
-- ---------------------------------------------------------------------------

create table layouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  rows smallint not null default 1 check (rows between 1 and 4),
  cols smallint not null default 1 check (cols between 1 and 4),
  sync_symbol boolean not null default false,
  sync_interval boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- optimistic concurrency: clients send the updated_at they read
  check (rows * cols <= 16)
);
create index on layouts (user_id, updated_at desc);

-- One row per chart cell. position 0..15 is the cell index in the grid.
create table chart_panes (
  id uuid primary key default gen_random_uuid(),
  layout_id uuid not null references layouts(id) on delete cascade,
  position smallint not null check (position between 0 and 15),
  symbol_id uuid references symbols(id) on delete set null,
  interval text not null default '1d' check (interval in ('1m', '5m', '15m', '1h', '4h', '1d', '1w', '1M')),
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  updated_at timestamptz not null default now(),
  unique (layout_id, position)
);
create index on chart_panes (symbol_id);

create table indicators (
  id uuid primary key default gen_random_uuid(),
  pane_id uuid not null references chart_panes(id) on delete cascade,
  kind text not null check (kind in ('sma', 'ema', 'rsi', 'macd', 'bollinger', 'volume')),
  inputs jsonb not null default '{}'::jsonb check (jsonb_typeof(inputs) = 'object'),
  style jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object'),
  visible boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now()
);
create index on indicators (pane_id, position);

create table drawings (
  id uuid primary key default gen_random_uuid(),
  pane_id uuid not null references chart_panes(id) on delete cascade,
  kind text not null check (kind in ('trendline', 'hline', 'fib', 'rect', 'text')),
  -- points: [{"t": "<ISO UTC time>", "p": <price number>}, ...]. Times are UTC, never bar indexes.
  points jsonb not null check (
    jsonb_typeof(points) = 'array' and jsonb_array_length(points) between 1 and 10
  ),
  style jsonb not null default '{}'::jsonb check (jsonb_typeof(style) = 'object'),
  locked boolean not null default false,
  visible boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on drawings (pane_id);

-- ---------------------------------------------------------------------------
-- Watchlists, alerts, notifications
-- ---------------------------------------------------------------------------

create table watchlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table watchlist_items (
  watchlist_id uuid not null references watchlists(id) on delete cascade,
  symbol_id uuid not null references symbols(id) on delete cascade,
  position integer not null default 0,
  added_at timestamptz not null default now(),
  primary key (watchlist_id, symbol_id)
);
create index on watchlist_items (symbol_id);

create table alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  symbol_id uuid not null references symbols(id) on delete cascade,
  direction text not null check (direction in ('above', 'below')),
  price numeric(20, 8) not null check (price > 0),
  status text not null default 'active' check (status in ('active', 'triggered', 'cancelled')),
  channels text[] not null default '{in_app}' check (channels <@ array['in_app', 'email']::text[]),
  triggered_at timestamptz,
  triggered_price numeric(20, 8),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((status = 'triggered') = (triggered_at is not null))
);
create index on alerts (user_id, created_at desc);
-- The evaluator only scans active alerts, per symbol.
create index on alerts (symbol_id) where status = 'active';

create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('alert_triggered', 'import_done', 'import_failed', 'billing')),
  payload jsonb not null default '{}'::jsonb check (jsonb_typeof(payload) = 'object'),
  read_at timestamptz,
  created_at timestamptz not null default now()
);
create index on notifications (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------

alter table profiles enable row level security;
alter table subscriptions enable row level security;
alter table csv_imports enable row level security;
alter table layouts enable row level security;
alter table chart_panes enable row level security;
alter table indicators enable row level security;
alter table drawings enable row level security;
alter table watchlists enable row level security;
alter table watchlist_items enable row level security;
alter table alerts enable row level security;
alter table notifications enable row level security;
alter table symbols enable row level security;
alter table bars enable row level security;
alter table stripe_events enable row level security;

-- Users read and write their own rows.
create policy own_profile on profiles for all
  using (id = auth.uid()) with check (id = auth.uid());

create policy own_csv_imports on csv_imports for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_layouts on layouts for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_watchlists on watchlists for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_alerts on alerts for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy own_notifications on notifications for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Nested rows: access through the parent.
create policy own_panes on chart_panes for all
  using (exists (select 1 from layouts l where l.id = layout_id and l.user_id = auth.uid()))
  with check (exists (select 1 from layouts l where l.id = layout_id and l.user_id = auth.uid()));

create policy own_indicators on indicators for all
  using (exists (select 1 from chart_panes p join layouts l on l.id = p.layout_id
                 where p.id = pane_id and l.user_id = auth.uid()))
  with check (exists (select 1 from chart_panes p join layouts l on l.id = p.layout_id
                 where p.id = pane_id and l.user_id = auth.uid()));

create policy own_drawings on drawings for all
  using (exists (select 1 from chart_panes p join layouts l on l.id = p.layout_id
                 where p.id = pane_id and l.user_id = auth.uid()))
  with check (exists (select 1 from chart_panes p join layouts l on l.id = p.layout_id
                 where p.id = pane_id and l.user_id = auth.uid()));

create policy own_watchlist_items on watchlist_items for all
  using (exists (select 1 from watchlists w where w.id = watchlist_id and w.user_id = auth.uid()))
  with check (exists (select 1 from watchlists w where w.id = watchlist_id and w.user_id = auth.uid()));

-- Read-only for users: their own plan. Writes happen only from the server with the service role.
create policy read_own_subscription on subscriptions for select
  using (user_id = auth.uid());

-- Market data is public to signed-in users. Clients never write it.
create policy read_symbols on symbols for select to authenticated using (true);
create policy read_bars on bars for select to authenticated using (true);

-- stripe_events has no policies: only the service role touches it.
