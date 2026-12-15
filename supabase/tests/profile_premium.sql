-- Run against a local or staging database containing only test data.
begin;

insert into auth.users (id, email) values
  ('eca00000-0000-4000-8000-000000000001', 'premium-member@example.test'),
  ('eca00000-0000-4000-8000-000000000002', 'premium-admin@example.test');

insert into public.user_roles (user_id, role)
values ('eca00000-0000-4000-8000-000000000002', 'admin');

-- Exercise profile creation when the member's profile is missing.
delete from public.profiles where id = 'eca00000-0000-4000-8000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub', 'eca00000-0000-4000-8000-000000000001', true);

do $$
begin
  begin
    insert into public.profiles (id, is_premium) values (auth.uid(), true);
    raise exception 'A member could create a Premium profile.';
  exception when insufficient_privilege then
    null;
  end;

  insert into public.profiles (id, display_name) values (auth.uid(), 'Member');
  update public.profiles set display_name = 'Updated' where id = auth.uid();
  if not exists (
    select 1 from public.profiles
    where id = auth.uid() and display_name = 'Updated' and not is_premium
  ) then
    raise exception 'Ordinary profile creation or editing failed.';
  end if;

  begin
    update public.profiles set is_premium = true where id = auth.uid();
    raise exception 'A member could change Premium directly.';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform public.admin_set_premium(auth.uid(), true);
    raise exception 'A member could call the administrative RPC.';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

select set_config('request.jwt.claim.sub', 'eca00000-0000-4000-8000-000000000002', true);

do $$
declare
  member_id constant uuid := 'eca00000-0000-4000-8000-000000000001';
begin
  perform public.admin_set_premium(member_id, true);
  if not exists (select 1 from public.profiles where id = member_id and is_premium) then
    raise exception 'An administrator could not grant Premium.';
  end if;

  perform public.admin_set_premium(member_id, false);
  if not exists (select 1 from public.profiles where id = member_id and not is_premium) then
    raise exception 'An administrator could not revoke Premium.';
  end if;
end;
$$;

rollback;
