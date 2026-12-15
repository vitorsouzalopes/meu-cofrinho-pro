-- Run against a local or staging database containing only test data.
begin;

insert into auth.users (id, email) values
  ('eca00000-0000-4000-8000-000000000007', 'quota-user-a@example.test'),
  ('eca00000-0000-4000-8000-000000000008', 'quota-user-b@example.test');

set local role service_role;
do $$
declare
  user_a constant uuid := 'eca00000-0000-4000-8000-000000000007';
  user_b constant uuid := 'eca00000-0000-4000-8000-000000000008';
begin
  for attempt in 1..10 loop
    if not public.consume_notification_event_quota(user_a) then
      raise exception 'An in-quota request was rejected.';
    end if;
  end loop;

  if public.consume_notification_event_quota(user_a) then
    raise exception 'A request exceeded the quota.';
  end if;

  if not public.consume_notification_event_quota(user_b) then
    raise exception 'One user exhausted another user''s quota.';
  end if;

  update public.notification_event_limits
  set window_started_at = statement_timestamp() - interval '1 minute'
  where user_id = user_a;

  if not public.consume_notification_event_quota(user_a) then
    raise exception 'The quota did not renew after the window expired.';
  end if;
end;
$$;

set local role authenticated;
do $$
begin
  begin
    perform public.consume_notification_event_quota('eca00000-0000-4000-8000-000000000007');
    raise exception 'A client session was able to invoke the quota RPC.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
