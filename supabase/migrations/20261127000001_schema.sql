-- Jhuri core schema. Money is integer taka (bigint). Every business table carries shop_id.
create extension if not exists vector;
create extension if not exists pg_trgm;

create schema if not exists app;

create or replace function app.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at = now(); return new; end $$;

-- ---------- identity & tenancy ----------
create table public.profiles (
  id uuid primary key,
  full_name text not null default '',
  phone text,
  is_platform_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  district text not null,
  brand_voice jsonb not null default '{}'::jsonb,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.shop_members (
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role text not null check (role in ('owner','staff','reseller')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (shop_id, user_id)
);
create index on public.shop_members(user_id);

-- Owner-only settings (staff cannot read): delivery fees, AI cap, demo clock.
create table public.shop_settings (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  fee_inside_dhaka bigint not null default 70,
  fee_sub_dhaka bigint not null default 100,
  fee_outside_dhaka bigint not null default 130,
  ai_daily_cap int not null default 500,
  auto_book_limit bigint not null default 10000,
  clock_offset_seconds bigint not null default 0,
  bkash_number text,
  nagad_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- catalog ----------
create table public.products (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  code text not null,
  title_bn text not null,
  title_en text not null,
  category text not null default 'general',
  price bigint not null check (price >= 0),
  image_url text,
  status text not null default 'active' check (status in ('active','draft','archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, code)
);

create table public.variants (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  color text,
  size text,
  price bigint not null check (price >= 0),
  stock_qty int not null default 0 check (stock_qty >= 0),
  reserved_qty int not null default 0 check (reserved_qty >= 0),
  low_stock_at int not null default 2,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reserved_within_stock check (reserved_qty <= stock_qty)
);
create index on public.variants(product_id);

-- ---------- customers & conversations ----------
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  name text not null,
  phone_e164 text,
  address text,
  district text,
  tags text[] not null default '{}',
  orders_count int not null default 0,
  returns_count int not null default 0,
  unreachable_count int not null default 0,
  consent_marketing boolean not null default false,
  anonymised_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.customers(shop_id, phone_e164);

create table public.conversations (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  channel text not null check (channel in ('facebook_comment','messenger','whatsapp')),
  customer_id uuid references public.customers(id) on delete set null,
  handle text not null default '',
  last_customer_msg_at timestamptz,
  summary text,
  is_demo_script boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.conversations(shop_id, last_customer_msg_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  direction text not null check (direction in ('in','out')),
  body text not null,
  attachment_url text,
  lang text check (lang in ('bn','en','banglish')),
  intent text,
  ai_draft boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.messages(conversation_id, created_at);

create table public.outbound_messages (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  conversation_id uuid references public.conversations(id) on delete cascade,
  kind text not null,
  body text not null,
  template text,
  status text not null default 'queued' check (status in ('queued','sent','blocked_window','needs_approval')),
  send_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- orders ----------
create sequence public.order_no_seq;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  order_no text not null,
  public_token uuid not null unique default gen_random_uuid(),
  customer_id uuid references public.customers(id) on delete set null,
  conversation_id uuid references public.conversations(id) on delete set null,
  reseller_id uuid references public.profiles(id) on delete set null,
  source text not null default 'manual' check (source in ('chat','live','manual','reseller','comment')),
  status text not null default 'draft' check (status in ('draft','awaiting_payment','confirmed','packed','shipped','delivered','returned','cancelled')),
  payment_mode text not null default 'prepaid' check (payment_mode in ('prepaid','cod','cod_advance')),
  subtotal bigint not null default 0,
  delivery_fee bigint not null default 0,
  discount bigint not null default 0,
  total bigint not null default 0,
  advance_due bigint not null default 0,
  ship_name text,
  ship_phone text,
  ship_address text,
  ship_district text,
  ship_zone text check (ship_zone in ('inside_dhaka','sub_dhaka','outside_dhaka')),
  cancel_reason text,
  idempotency_key text unique,
  stock_released boolean not null default false,
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_id, order_no)
);
create index on public.orders(shop_id, status, created_at desc);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  variant_id uuid not null references public.variants(id),
  qty int not null check (qty > 0),
  unit_price bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.order_items(order_id);

create table public.order_events (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null,
  label text not null,
  actor_type text not null check (actor_type in ('user','agent','system','customer')),
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.order_events(order_id, created_at);

-- ---------- money ----------
create table public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  method text not null check (method in ('bkash','nagad')),
  trx_id text not null,
  amount bigint not null,
  sender_phone text,
  received_at timestamptz not null default now(),
  matched_order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (method, trx_id)
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  method text not null check (method in ('bkash','nagad','cod')),
  amount bigint not null,
  trx_id text,
  screenshot_url text,
  status text not null default 'pending' check (status in ('pending','verified','mismatch','duplicate')),
  verified_by text check (verified_by in ('rule','human')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.payments(order_id);

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  courier text not null check (courier in ('pathao','steadfast','redx')),
  tracking_no text not null,
  zone text not null check (zone in ('inside_dhaka','sub_dhaka','outside_dhaka')),
  fee bigint not null,
  cod_amount bigint not null default 0,
  status text not null default 'booked' check (status in ('booked','picked','in_transit','delivered','returned')),
  events jsonb not null default '[]'::jsonb,
  booked_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.shipments(order_id);

-- ---------- resellers ----------
create table public.reseller_products (
  shop_id uuid not null references public.shops(id) on delete cascade,
  reseller_id uuid not null references public.profiles(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  reseller_price bigint not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (reseller_id, product_id)
);

create table public.commission_ledger (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  reseller_id uuid not null references public.profiles(id) on delete cascade,
  order_id uuid references public.orders(id) on delete set null,
  amount bigint not null,
  type text not null check (type in ('earned','paid')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- live selling ----------
create table public.live_sessions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  title text not null,
  status text not null default 'planned' check (status in ('planned','live','ended')),
  started_at timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.live_comments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  handle text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.live_claims (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  session_id uuid not null references public.live_sessions(id) on delete cascade,
  comment_id uuid references public.live_comments(id) on delete set null,
  customer_id uuid references public.customers(id) on delete set null,
  variant_id uuid not null references public.variants(id),
  qty int not null check (qty > 0),
  status text not null default 'held' check (status in ('held','confirmed','expired')),
  order_id uuid references public.orders(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- content ----------
create table public.posts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  product_id uuid references public.products(id) on delete set null,
  lang text not null check (lang in ('bn','en','banglish')),
  caption text not null,
  hashtags text[] not null default '{}',
  status text not null default 'draft' check (status in ('draft','edited','published')),
  ai_draft boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- knowledge & memory ----------
create table public.kb_documents (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops(id) on delete cascade, -- null = global
  slug text not null,
  title text not null,
  body text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.kb_chunks (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops(id) on delete cascade,
  document_id uuid not null references public.kb_documents(id) on delete cascade,
  content text not null,
  embedding vector(768),
  tsv tsvector generated always as (to_tsvector('simple', content)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index kb_chunks_tsv_idx on public.kb_chunks using gin (tsv);
create index kb_chunks_trgm_idx on public.kb_chunks using gin (content gin_trgm_ops);
create index kb_chunks_vec_idx on public.kb_chunks using hnsw (embedding vector_cosine_ops);

create table public.agent_memory (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  subject text not null check (subject in ('seller','customer')),
  subject_id uuid not null,
  key text not null,
  value text not null,
  source text not null,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- AI governance ----------
create table public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops(id) on delete cascade,
  agent text not null,
  task text not null,
  input_redacted text not null,
  output jsonb,
  provider text,
  model text,
  key_alias text,
  latency_ms int,
  fallback text not null default 'none' check (fallback in ('none','provider','rules')),
  attempts jsonb not null default '[]'::jsonb,
  checks jsonb not null default '[]'::jsonb,
  decision text not null default 'auto' check (decision in ('auto','approval','none')),
  is_seed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.agent_runs(shop_id, created_at desc);

create table public.approvals (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  agent_run_id uuid references public.agent_runs(id) on delete set null,
  action text not null,
  reason text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  shop_id uuid references public.shops(id) on delete set null,
  actor_type text not null check (actor_type in ('user','agent','system')),
  actor_id text,
  action text not null,
  entity text not null,
  entity_id text,
  diff jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.audit_logs(shop_id, created_at desc);

-- Serverless has no memory: limiters, usage counters and circuit breakers live here.
create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  count int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (key, window_start)
);

-- ---------- privacy ----------
create table public.consents (
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid not null references public.customers(id) on delete cascade,
  purpose text not null check (purpose in ('marketing','order_updates')),
  granted boolean not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (customer_id, purpose)
);

create table public.data_requests (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  type text not null check (type in ('export','delete')),
  status text not null default 'pending' check (status in ('pending','otp_sent','completed')),
  otp_hash text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.uploads (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops(id) on delete cascade,
  path text not null unique,
  mime text not null,
  bytes int not null,
  data bytea, -- only used when Supabase Storage is not configured
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers on every table
do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('create trigger touch_%1$s before update on public.%1$I for each row execute function app.touch_updated_at()', t);
  end loop;
end $$;
