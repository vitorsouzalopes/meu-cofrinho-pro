begin;

create or replace function public.protect_is_premium()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.is_premium is false then
      return new;
    end if;
  elsif new.is_premium is not distinct from old.is_premium then
    return new;
  end if;

  if (auth.uid() is not null or current_user in ('anon', 'authenticated'))
     and not coalesce(public.has_role(auth.uid(), 'admin'), false) then
    raise exception 'Somente administradores podem alterar o acesso Premium.'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protect_premium on public.profiles;
create trigger profiles_protect_premium
before insert or update of is_premium on public.profiles
for each row execute function public.protect_is_premium();

revoke all on function public.protect_is_premium() from public, anon, authenticated;

create or replace function public.admin_set_premium(_user_id uuid, _value boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.has_role(auth.uid(), 'admin') then
    raise exception 'Acesso administrativo necessário.' using errcode = '42501';
  end if;

  update public.profiles
  set is_premium = _value, updated_at = now()
  where id = _user_id;
end;
$$;

revoke all on function public.admin_set_premium(uuid, boolean) from public, anon;
grant execute on function public.admin_set_premium(uuid, boolean) to authenticated;

drop policy if exists "Admins can view all profiles" on public.profiles;
create policy "Admins can view all profiles" on public.profiles
for select to authenticated using (public.has_role(auth.uid(), 'admin'));

commit;
