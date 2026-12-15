begin;

create table public.notification_event_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_started_at timestamptz not null,
  request_count integer not null check (request_count between 1 and 10)
);

alter table public.notification_event_limits enable row level security;
revoke all on public.notification_event_limits from public, anon, authenticated;
grant select, insert, update on public.notification_event_limits to service_role;

create function public.consume_notification_event_quota(p_user_id uuid)
returns boolean
language plpgsql
security invoker
set search_path = ''
as $$
declare
  checked_at timestamptz := statement_timestamp();
  window_cutoff timestamptz := checked_at - interval '1 minute';
  allowed boolean;
begin
  insert into public.notification_event_limits as quota
    (user_id, window_started_at, request_count)
  values (p_user_id, checked_at, 1)
  on conflict (user_id) do update
  set window_started_at = case when quota.window_started_at <= window_cutoff
        then excluded.window_started_at else quota.window_started_at end,
      request_count = case when quota.window_started_at <= window_cutoff
        then 1 else quota.request_count + 1 end
  where quota.window_started_at <= window_cutoff or quota.request_count < 10
  returning true into allowed;

  return coalesce(allowed, false);
end;
$$;

revoke all on function public.consume_notification_event_quota(uuid) from public, anon, authenticated;
grant execute on function public.consume_notification_event_quota(uuid) to service_role;

commit;
