begin;

alter table public.leads
  add column submission_key uuid,
  add column submission_hash text,
  add constraint leads_submission_key_unique unique (submission_key);

create table public.lead_notifications (
  lead_id uuid primary key references public.leads(id) on delete cascade,
  payload jsonb not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed', 'uncertain')),
  attempts integer not null default 0,
  attempted_at timestamptz,
  resolved_at timestamptz,
  provider_message_id text,
  last_error text
);

alter table public.lead_notifications enable row level security;
revoke all on public.lead_notifications from public, anon, authenticated;
grant select, insert, update on public.lead_notifications to service_role;

create table public.lead_notification_attempts (
  lead_id uuid references public.lead_notifications(lead_id) on delete cascade,
  attempt integer,
  started_at timestamptz not null,
  resolved_at timestamptz,
  status text not null check (status in ('processing', 'sent', 'failed', 'uncertain')),
  provider_message_id text,
  detail text,
  primary key (lead_id, attempt)
);

alter table public.lead_notification_attempts enable row level security;
revoke all on public.lead_notification_attempts from public, anon, authenticated;
grant select, insert, update on public.lead_notification_attempts to service_role;

create function public.capture_site_lead(p_key uuid, p_lead jsonb, p_notification jsonb)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  captured_id uuid;
  fingerprint text := pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_lead::text, 'UTF8')), 'hex');
begin
  if p_key is null then
    raise exception using errcode = '22004', message = 'Submission key required';
  end if;

  insert into public.leads (
    submission_key, submission_hash, name, email, whatsapp, company, agent_id, score, answers, source
  ) values (
    p_key, fingerprint, p_lead->>'name', p_lead->>'email', p_lead->>'whatsapp', p_lead->>'company',
    p_lead->>'agent_id', (p_lead->>'score')::integer, p_lead->'answers', p_lead->>'source'
  )
  on conflict (submission_key) do nothing
  returning id into captured_id;

  if captured_id is not null then
    insert into public.lead_notifications (lead_id, payload) values (captured_id, p_notification);
  else
    select id into captured_id
      from public.leads
      where submission_key = p_key and submission_hash = fingerprint;
    if not found then
      raise exception using errcode = 'PT409', message = 'Submission key conflicts with existing lead';
    end if;
  end if;

  return captured_id;
end;
$$;

create function public.claim_lead_notification(p_lead_id uuid, p_retry_failed boolean)
returns table (status text, attempts integer, payload jsonb)
language plpgsql
set search_path = ''
as $$
declare
  notification public.lead_notifications%rowtype;
begin
  select n.* into notification
    from public.lead_notifications n where n.lead_id = p_lead_id for update;
  if not found then return; end if;

  if notification.status = 'pending' or (p_retry_failed and notification.status = 'failed') then
    update public.lead_notifications n
      set status = 'processing', attempts = n.attempts + 1, attempted_at = clock_timestamp(),
          resolved_at = null, last_error = null, provider_message_id = null
      where n.lead_id = p_lead_id
      returning n.* into notification;
    insert into public.lead_notification_attempts (lead_id, attempt, started_at, status)
      values (p_lead_id, notification.attempts, notification.attempted_at, 'processing');
    return query select notification.status, notification.attempts, notification.payload;
    return;
  end if;

  if notification.status = 'processing'
    and notification.attempted_at < clock_timestamp() - interval '5 minutes' then
    update public.lead_notifications n
      set status = 'uncertain', last_error = 'processing_timeout', resolved_at = clock_timestamp()
      where n.lead_id = p_lead_id;
    update public.lead_notification_attempts a
      set status = 'uncertain', detail = 'processing_timeout', resolved_at = clock_timestamp()
      where a.lead_id = p_lead_id and a.attempt = notification.attempts;
    notification.status := 'uncertain';
  end if;

  return query select notification.status, notification.attempts, null::jsonb;
end;
$$;

-- Only the same attempt may finish. Reconciliation also requires the expected state.
create function public.resolve_lead_notification(
  p_lead_id uuid, p_attempt integer, p_expected text, p_status text, p_provider_id text, p_detail text
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  resolved_time timestamptz := clock_timestamp();
begin
  if p_expected is null or p_status is null or
    not ((p_expected = 'processing' and p_status in ('sent', 'failed', 'uncertain'))
      or (p_expected = 'uncertain' and p_status in ('sent', 'failed'))) then
    raise exception using errcode = '22023', message = 'Invalid notification transition';
  end if;

  update public.lead_notifications n
    set status = p_status, resolved_at = resolved_time, provider_message_id = p_provider_id, last_error = p_detail
    where n.lead_id = p_lead_id and n.attempts = p_attempt and n.status = p_expected;
  if not found then return false; end if;

  update public.lead_notification_attempts a
    set status = p_status, resolved_at = resolved_time, provider_message_id = p_provider_id,
        detail = case when p_expected = 'uncertain' then concat_ws(' | ', a.detail, p_detail) else p_detail end
    where a.lead_id = p_lead_id and a.attempt = p_attempt;
  return true;
end;
$$;

revoke execute on function public.capture_site_lead(uuid, jsonb, jsonb) from public, anon, authenticated;
revoke execute on function public.claim_lead_notification(uuid, boolean) from public, anon, authenticated;
revoke execute on function public.resolve_lead_notification(uuid, integer, text, text, text, text) from public, anon, authenticated;
grant execute on function public.resolve_lead_notification(uuid, integer, text, text, text, text) to service_role;
grant execute on function public.capture_site_lead(uuid, jsonb, jsonb) to service_role;
grant execute on function public.claim_lead_notification(uuid, boolean) to service_role;

commit;
