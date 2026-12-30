-- Apply only after review, initially in an isolated database. No existing table is altered.
begin;
create table if not exists public.mce_analytics_checkouts (
  token uuid primary key default gen_random_uuid(),
  consent_hash text not null check (consent_hash ~ '^[a-f0-9]{64}$'),
  client_id text not null check (client_id ~ '^[0-9]{1,20}\.[0-9]{1,20}$'),
  ga_id text not null check (ga_id ~ '^G-[A-Z0-9]{5,20}$'),
  sku text not null check (sku in ('estoque','fluxo-de-caixa','dre','precos','fornecedores')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '7 days'
);
create index if not exists mce_analytics_checkouts_consent_idx on public.mce_analytics_checkouts(consent_hash);
create table if not exists public.mce_analytics_revocations (
  consent_hash text primary key check (consent_hash ~ '^[a-f0-9]{64}$'),
  expires_at timestamptz not null default now()+interval '180 days'
);
create table if not exists public.mce_kiwify_analytics_orders (
  order_id uuid primary key, sku text not null check (sku in ('estoque','fluxo-de-caixa','dre','precos','fornecedores')),
  status text not null check(status in ('paid','refunded','chargedback')),
  approved_at timestamptz not null, updated_at timestamptz not null, reversed_at timestamptz,
  base_cents integer not null check(base_cents>0), charge_cents integer not null check(charge_cents>0),
  checkout_token uuid, -- no client identifier or personal data in the financial ledger
  purchase_state text not null default 'pending' check(purchase_state in ('pending','processing','sent','uncertain')),
  refund_state text not null default 'pending' check(refund_state in ('pending','processing','sent','uncertain'))
);
create index if not exists mce_kiwify_orders_approved_idx on public.mce_kiwify_analytics_orders(approved_at);
alter table public.mce_analytics_checkouts enable row level security;
alter table public.mce_analytics_revocations enable row level security;
alter table public.mce_kiwify_analytics_orders enable row level security;
revoke all on public.mce_analytics_checkouts,public.mce_analytics_revocations,public.mce_kiwify_analytics_orders from public,anon,authenticated;
grant select,insert,update,delete on public.mce_analytics_checkouts,public.mce_analytics_revocations,public.mce_kiwify_analytics_orders to service_role;

create or replace function public.mce_purge_analytics() returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  delete from public.mce_analytics_checkouts where expires_at<=now();
  delete from public.mce_analytics_revocations where expires_at<=now();
  update public.mce_kiwify_analytics_orders o set checkout_token=null where checkout_token is not null
    and not exists(select 1 from public.mce_analytics_checkouts c where c.token=o.checkout_token);
end; $$;

create or replace function public.mce_register_checkout(p_sku text,p_consent_hash text,p_client_id text,p_ga_id text,p_consent_expires_at timestamptz)
returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_token uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_consent_hash,0));
  if p_consent_expires_at<=now() or p_consent_expires_at>now()+interval '181 days' then return null; end if;
  if exists(select 1 from public.mce_analytics_revocations where consent_hash=p_consent_hash and expires_at>now()) then return null; end if;
  -- Limit per-consent requests; no tracking token is needed to buy.
  if (select count(*) from public.mce_analytics_checkouts where consent_hash=p_consent_hash and created_at>now()-interval '1 hour')>=30 then return null; end if;
  insert into public.mce_analytics_checkouts(sku,consent_hash,client_id,ga_id,expires_at) values(p_sku,p_consent_hash,p_client_id,p_ga_id,least(p_consent_expires_at,now()+interval '7 days')) returning token into v_token;
  return v_token;
end; $$;

create or replace function public.mce_revoke_checkout(p_consent_hash text) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_consent_hash,0));
  insert into public.mce_analytics_revocations(consent_hash) values(p_consent_hash)
    on conflict(consent_hash) do update set expires_at=greatest(mce_analytics_revocations.expires_at,now()+interval '180 days');
  update public.mce_kiwify_analytics_orders o set checkout_token=null
    where o.checkout_token in (select c.token from public.mce_analytics_checkouts c where c.consent_hash=p_consent_hash);
  delete from public.mce_analytics_checkouts where consent_hash=p_consent_hash;
end; $$;

create or replace function public.mce_reconcile_kiwify_sale(p_sale jsonb) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  insert into public.mce_kiwify_analytics_orders(order_id,sku,status,approved_at,updated_at,reversed_at,base_cents,charge_cents,checkout_token)
  values((p_sale->>'id')::uuid,p_sale->>'sku',p_sale->>'status',(p_sale->>'approved_at')::timestamptz,(p_sale->>'updated_at')::timestamptz,
    (p_sale->>'reversed_at')::timestamptz,(p_sale->>'base_cents')::integer,(p_sale->>'charge_cents')::integer,
    (select c.token from public.mce_analytics_checkouts c where c.token=(p_sale->>'checkout_token')::uuid
      and c.sku=p_sale->>'sku' and c.expires_at>now()))
  on conflict(order_id) do update set status=excluded.status, updated_at=excluded.updated_at,
    reversed_at=coalesce(mce_kiwify_analytics_orders.reversed_at,excluded.reversed_at)
  where mce_kiwify_analytics_orders.sku=excluded.sku
    and mce_kiwify_analytics_orders.updated_at<=excluded.updated_at
    and (mce_kiwify_analytics_orders.status='paid' or excluded.status<>'paid');
end; $$;

create or replace function public.mce_claim_ga_event(p_order_id uuid,p_event text,p_ga_id text)
returns table(order_id uuid,sku text,base_cents integer,client_id text)
language plpgsql security invoker set search_path=public,pg_temp as $$
declare o public.mce_kiwify_analytics_orders%rowtype; c public.mce_analytics_checkouts%rowtype;
begin
  select * into o from public.mce_kiwify_analytics_orders x where x.order_id=p_order_id for update;
  if not found or o.checkout_token is null then return; end if;
  select * into c from public.mce_analytics_checkouts x where x.token=o.checkout_token;
  if not found or c.sku<>o.sku or c.ga_id<>p_ga_id or c.expires_at<=now()
    or o.approved_at<c.created_at-interval '1 minute' or o.approved_at>c.expires_at
    or exists(select 1 from public.mce_analytics_revocations r where r.consent_hash=c.consent_hash and r.expires_at>now()) then return; end if;
  if p_event='purchase' and o.status='paid' and o.purchase_state='pending' then
    update public.mce_kiwify_analytics_orders x set purchase_state='processing' where x.order_id=p_order_id;
  elsif p_event='refund' and o.status in('refunded','chargedback') and o.purchase_state='sent' and o.refund_state='pending' then
    update public.mce_kiwify_analytics_orders x set refund_state='processing' where x.order_id=p_order_id;
  else return;
  end if;
  return query select o.order_id,o.sku,o.base_cents,c.client_id;
end; $$;

create or replace function public.mce_resolve_ga_event(p_order_id uuid,p_event text,p_result text) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if p_result not in ('sent','uncertain') then raise exception 'invalid delivery'; end if;
  if p_event='purchase' then update public.mce_kiwify_analytics_orders set purchase_state=p_result where order_id=p_order_id and purchase_state='processing';
  elsif p_event='refund' then update public.mce_kiwify_analytics_orders set refund_state=p_result where order_id=p_order_id and refund_state='processing';
  else raise exception 'invalid event'; end if;
end; $$;

-- Period filter applies to approval and reversal separately (Fortaleza).
create or replace function public.mce_analytics_financial_summary(p_from timestamptz,p_until timestamptz)
returns table(sku text,approved bigint,reversed bigint,gross_cents bigint,reversed_cents bigint,attributed bigint,uncertain bigint)
language sql stable security invoker set search_path=public,pg_temp as $$
  select o.sku,
    count(*) filter(where approved_at>=p_from and approved_at<p_until),
    count(*) filter(where reversed_at>=p_from and reversed_at<p_until),
    coalesce(sum(charge_cents) filter(where approved_at>=p_from and approved_at<p_until),0),
    coalesce(sum(charge_cents) filter(where reversed_at>=p_from and reversed_at<p_until),0),
    count(*) filter(where approved_at>=p_from and approved_at<p_until and purchase_state='sent'),
    count(*) filter(where approved_at>=p_from and approved_at<p_until and purchase_state in ('processing','uncertain'))
  from public.mce_kiwify_analytics_orders o
  where (approved_at>=p_from and approved_at<p_until) or (reversed_at>=p_from and reversed_at<p_until)
  group by o.sku;
$$;

revoke execute on function public.mce_purge_analytics(),public.mce_register_checkout(text,text,text,text,timestamptz),public.mce_revoke_checkout(text),public.mce_reconcile_kiwify_sale(jsonb),public.mce_claim_ga_event(uuid,text,text),public.mce_resolve_ga_event(uuid,text,text),public.mce_analytics_financial_summary(timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.mce_purge_analytics(),public.mce_register_checkout(text,text,text,text,timestamptz),public.mce_revoke_checkout(text),public.mce_reconcile_kiwify_sale(jsonb),public.mce_claim_ga_event(uuid,text,text),public.mce_resolve_ga_event(uuid,text,text),public.mce_analytics_financial_summary(timestamptz,timestamptz) to service_role;
commit;
