-- Row-level security, role helpers, immutable audit log, atomic stock functions.

alter table public.profiles
  add constraint profiles_user_fk foreign key (id) references auth.users(id) on delete cascade;

-- ---------- role helpers (security definer so policies don't recurse) ----------
create or replace function app.my_role(p_shop uuid) returns text
language sql stable security definer set search_path = public as $$
  select role from public.shop_members where shop_id = p_shop and user_id = auth.uid()
$$;

create or replace function app.has_role(p_shop uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.shop_members
                 where shop_id = p_shop and user_id = auth.uid() and role = any (p_roles))
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_platform_admin from public.profiles where id = auth.uid()), false)
$$;

create or replace function app.reseller_has_product(p_product uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.reseller_products
                 where product_id = p_product and reseller_id = auth.uid())
$$;

create or replace function app.reseller_owns_order(p_order uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.orders where id = p_order and reseller_id = auth.uid())
$$;

grant usage on schema app to authenticated;
grant execute on all functions in schema app to authenticated;

-- ---------- grants: anon gets nothing; public pages are served by the server ----------
revoke all on all tables in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
revoke update, delete, truncate on public.audit_logs from authenticated, anon;
revoke all on public.rate_limits from authenticated, anon;
revoke all on public.uploads from anon;

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    -- platform admins can read everything (the admin console masks PII)
    execute format('create policy admin_read on public.%I for select to authenticated using (app.is_admin())', t);
  end loop;
end $$;

-- Tables that owner + staff fully manage.
do $$
declare t text;
begin
  foreach t in array array['customers','conversations','messages','outbound_messages','order_events',
    'payments','shipments','wallet_transactions','live_sessions','live_comments','live_claims','posts',
    'agent_memory','consents','data_requests','uploads','agent_runs'] loop
    execute format($p$create policy team_all on public.%I for all to authenticated
      using (app.has_role(shop_id, array['owner','staff']))
      with check (app.has_role(shop_id, array['owner','staff']))$p$, t);
  end loop;
end $$;

-- profiles: self, plus people you share a shop with
create policy self_rw on public.profiles for all to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and is_platform_admin = false);
create policy comember_read on public.profiles for select to authenticated
  using (exists (select 1 from public.shop_members a join public.shop_members b on a.shop_id = b.shop_id
                 where a.user_id = auth.uid() and b.user_id = profiles.id));

-- shops
create policy member_read on public.shops for select to authenticated using (app.my_role(id) is not null);
create policy owner_update on public.shops for update to authenticated
  using (app.has_role(id, array['owner'])) with check (app.has_role(id, array['owner']));

-- shop_members
create policy member_read on public.shop_members for select to authenticated using (app.my_role(shop_id) is not null);
create policy owner_manage on public.shop_members for all to authenticated
  using (app.has_role(shop_id, array['owner'])) with check (app.has_role(shop_id, array['owner']));

-- settings & payouts: owner only
create policy owner_all on public.shop_settings for all to authenticated
  using (app.has_role(shop_id, array['owner'])) with check (app.has_role(shop_id, array['owner']));
create policy owner_all on public.commission_ledger for all to authenticated
  using (app.has_role(shop_id, array['owner'])) with check (app.has_role(shop_id, array['owner']));
create policy reseller_read_own on public.commission_ledger for select to authenticated
  using (reseller_id = auth.uid());

-- catalog: team manages; resellers see only shared products
create policy team_all on public.products for all to authenticated
  using (app.has_role(shop_id, array['owner','staff'])) with check (app.has_role(shop_id, array['owner','staff']));
create policy reseller_read on public.products for select to authenticated
  using (app.reseller_has_product(id));
create policy team_all on public.variants for all to authenticated
  using (app.has_role(shop_id, array['owner','staff'])) with check (app.has_role(shop_id, array['owner','staff']));
create policy reseller_read on public.variants for select to authenticated
  using (app.reseller_has_product(product_id));

create policy owner_all on public.reseller_products for all to authenticated
  using (app.has_role(shop_id, array['owner'])) with check (app.has_role(shop_id, array['owner']));
create policy staff_read on public.reseller_products for select to authenticated
  using (app.has_role(shop_id, array['staff']));
create policy reseller_read_own on public.reseller_products for select to authenticated
  using (reseller_id = auth.uid());

-- orders: team manages; resellers see and create only their own
create policy team_all on public.orders for all to authenticated
  using (app.has_role(shop_id, array['owner','staff'])) with check (app.has_role(shop_id, array['owner','staff']));
create policy reseller_own on public.orders for select to authenticated
  using (reseller_id = auth.uid() and app.has_role(shop_id, array['reseller']));
create policy reseller_insert on public.orders for insert to authenticated
  with check (reseller_id = auth.uid() and app.has_role(shop_id, array['reseller']));
create policy team_all on public.order_items for all to authenticated
  using (app.has_role(shop_id, array['owner','staff'])) with check (app.has_role(shop_id, array['owner','staff']));
create policy reseller_own on public.order_items for select to authenticated
  using (app.reseller_owns_order(order_id));
create policy reseller_own_customers on public.customers for select to authenticated
  using (exists (select 1 from public.orders o where o.customer_id = customers.id and o.reseller_id = auth.uid()));

-- approvals: payouts are owner-only
create policy team_rw on public.approvals for all to authenticated
  using (app.has_role(shop_id, array['owner']) or (app.has_role(shop_id, array['staff']) and action <> 'payout'))
  with check (app.has_role(shop_id, array['owner']) or (app.has_role(shop_id, array['staff']) and action <> 'payout'));

-- knowledge base: global docs readable by any signed-in user; shop docs by team
create policy kb_read on public.kb_documents for select to authenticated
  using (shop_id is null or app.my_role(shop_id) is not null);
create policy kb_write on public.kb_documents for all to authenticated
  using (shop_id is not null and app.has_role(shop_id, array['owner','staff']))
  with check (shop_id is not null and app.has_role(shop_id, array['owner','staff']));
create policy kb_read on public.kb_chunks for select to authenticated
  using (shop_id is null or app.my_role(shop_id) is not null);
create policy kb_write on public.kb_chunks for all to authenticated
  using (shop_id is not null and app.has_role(shop_id, array['owner','staff']))
  with check (shop_id is not null and app.has_role(shop_id, array['owner','staff']));

-- audit: append-only; team reads, any member writes rows for its own shop
create policy team_read on public.audit_logs for select to authenticated
  using (app.has_role(shop_id, array['owner','staff']));
create policy member_insert on public.audit_logs for insert to authenticated
  with check (app.my_role(shop_id) is not null);

-- ---------- immutable audit log ----------
-- Even the table owner cannot UPDATE; DELETE/TRUNCATE only inside reset_demo_shop().
create or replace function app.audit_guard() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' and coalesce(current_setting('jhuri.audit_reset', true), '') = 'on' then
    return old;
  end if;
  raise exception 'audit_logs is append-only (% blocked)', tg_op using errcode = '42501';
end $$;
create trigger audit_no_update before update or delete on public.audit_logs
  for each row execute function app.audit_guard();
create trigger audit_no_truncate before truncate on public.audit_logs
  for each statement execute function app.audit_guard();

-- ---------- atomic stock ----------
create or replace function public.reserve_stock(p_variant uuid, p_qty int) returns boolean
language sql as $$
  with u as (
    update public.variants set reserved_qty = reserved_qty + p_qty
    where id = p_variant and stock_qty - reserved_qty >= p_qty
    returning 1)
  select exists (select 1 from u)
$$;

create or replace function public.release_stock(p_variant uuid, p_qty int) returns void
language sql as $$
  update public.variants set reserved_qty = greatest(reserved_qty - p_qty, 0) where id = p_variant
$$;

-- On dispatch the held units leave the shelf.
create or replace function public.commit_stock(p_variant uuid, p_qty int) returns void
language sql as $$
  update public.variants
  set stock_qty = stock_qty - least(p_qty, stock_qty), reserved_qty = greatest(reserved_qty - p_qty, 0)
  where id = p_variant
$$;

create or replace function public.restock(p_variant uuid, p_qty int) returns void
language sql as $$
  update public.variants set stock_qty = stock_qty + p_qty where id = p_variant
$$;

create or replace function public.next_order_no() returns text
language sql as $$
  select 'JH-' || to_char(now() at time zone 'Asia/Dhaka', 'YYMM') || '-'
         || lpad(((nextval('public.order_no_seq') - 1) % 10000 + 1)::text, 4, '0')
$$;

-- ---------- Postgres-backed limiter (service role only) ----------
create or replace function app.hit(p_key text, p_window_seconds int, p_amount int default 1) returns int
language sql as $$
  insert into public.rate_limits as r (key, window_start, count)
  values (p_key, to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds), p_amount)
  on conflict (key, window_start) do update set count = r.count + p_amount
  returning count
$$;
revoke execute on function app.hit(text, int, int) from authenticated;

-- ---------- demo reset ----------
-- Clears a demo shop's operational data (the server re-seeds it). Refuses real tenants.
create or replace function public.reset_demo_shop(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_demo boolean;
begin
  select is_demo into v_demo from public.shops where id = p_shop;
  if v_demo is distinct from true then
    raise exception 'reset_demo_shop: % is not a demo shop', p_shop using errcode = '42501';
  end if;
  if auth.uid() is not null and not app.is_admin() then
    raise exception 'reset_demo_shop: platform admin only' using errcode = '42501';
  end if;

  delete from public.approvals where shop_id = p_shop;
  delete from public.agent_runs where shop_id = p_shop;
  delete from public.live_claims where shop_id = p_shop;
  delete from public.live_comments where shop_id = p_shop;
  delete from public.live_sessions where shop_id = p_shop;
  delete from public.commission_ledger where shop_id = p_shop;
  delete from public.reseller_products where shop_id = p_shop;
  delete from public.wallet_transactions where shop_id = p_shop;
  delete from public.orders where shop_id = p_shop;
  delete from public.outbound_messages where shop_id = p_shop;
  delete from public.conversations where shop_id = p_shop;
  delete from public.data_requests where shop_id = p_shop;
  delete from public.customers where shop_id = p_shop;
  delete from public.posts where shop_id = p_shop;
  delete from public.agent_memory where shop_id = p_shop;
  delete from public.variants where shop_id = p_shop;
  delete from public.products where shop_id = p_shop;
  delete from public.kb_documents where shop_id = p_shop;
  delete from public.uploads where shop_id = p_shop;
  delete from public.rate_limits where key like 'ai:shop:' || p_shop::text || '%';
  update public.shop_settings set clock_offset_seconds = 0 where shop_id = p_shop;

  perform set_config('jhuri.audit_reset', 'on', true);
  delete from public.audit_logs where shop_id = p_shop;
  perform set_config('jhuri.audit_reset', 'off', true);

  insert into public.audit_logs (shop_id, actor_type, actor_id, action, entity, entity_id, diff)
  values (p_shop, case when auth.uid() is null then 'system' else 'user' end,
          coalesce(auth.uid()::text, 'cron'), 'demo.reset', 'shop', p_shop::text, '{}'::jsonb);
end $$;
revoke execute on function public.reset_demo_shop(uuid) from public, anon;
grant execute on function public.reset_demo_shop(uuid) to authenticated;

-- ---------- runtime settings readable by any member (fees, demo clock) ----------
-- shop_settings itself stays owner-only; this exposes just what operations need.
create or replace function public.shop_runtime(p_shop uuid)
returns table (fee_inside_dhaka bigint, fee_sub_dhaka bigint, fee_outside_dhaka bigint, ai_daily_cap int,
               auto_book_limit bigint, clock_offset_seconds bigint, now_at timestamptz, bkash_number text, nagad_number text)
language sql stable security definer set search_path = public as $$
  select s.fee_inside_dhaka, s.fee_sub_dhaka, s.fee_outside_dhaka, s.ai_daily_cap, s.auto_book_limit,
         s.clock_offset_seconds, now() + make_interval(secs => s.clock_offset_seconds), s.bkash_number, s.nagad_number
  from public.shop_settings s
  where s.shop_id = p_shop and (auth.uid() is null or app.my_role(p_shop) is not null or app.is_admin())
$$;
grant execute on function public.shop_runtime(uuid) to authenticated;
