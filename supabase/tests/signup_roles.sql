-- Run against a local or staging database containing only test data.
begin;

do $$
begin
  -- Reject the legacy administrative branch even when its address is unavailable.
  if strpos(pg_get_functiondef('public.handle_new_user()'::regprocedure), quote_literal('admin')) > 0 then
    raise exception 'The signup trigger still contains an admin assignment.';
  end if;
end;
$$;

insert into auth.users (id, email, raw_user_meta_data, raw_app_meta_data) values
  ('eca00000-0000-4000-8000-000000000003', 'signup-password@example.test',
   '{"display_name":"Password fixture","role":"admin"}'::jsonb, '{"provider":"email"}'::jsonb),
  ('eca00000-0000-4000-8000-000000000004', 'signup-google@example.test',
   '{"display_name":"Google fixture","is_admin":true}'::jsonb, '{"provider":"google"}'::jsonb);

do $$
begin
  if (select count(*) from public.profiles where
        (id = 'eca00000-0000-4000-8000-000000000003' and display_name = 'Password fixture')
        or (id = 'eca00000-0000-4000-8000-000000000004' and display_name = 'Google fixture')) <> 2 then
    raise exception 'The signup trigger failed to create both profiles.';
  end if;

  if exists (
    select 1
    from (values ('eca00000-0000-4000-8000-000000000003'::uuid),
                 ('eca00000-0000-4000-8000-000000000004'::uuid)) as fixture(id)
    left join public.user_roles as role on role.user_id = fixture.id
    group by fixture.id
    having count(role.role) <> 1 or count(*) filter (where role.role = 'user') <> 1
  ) then
    raise exception 'Each new account must receive exactly one role, user.';
  end if;
end;
$$;

rollback;
