begin;

-- 注册不再要求填写昵称：缺失或为空时使用用户名，之后可在社区账号里修改。
create or replace function public.create_community_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  registration jsonb := new.raw_app_meta_data->'community_registration';
  login_name text := registration->>'username';
  nickname_value text := coalesce(nullif(btrim(registration->>'nickname'), ''), login_name);
begin
  if registration is null or exists (select 1 from public.community_profiles where user_id = new.id) then
    return new;
  end if;

  if new.email is distinct from login_name || '@community.hh-jianpu.invalid' then
    raise exception 'Invalid community account';
  end if;

  update public.community_invites
     set used_at = now()
   where code_hash = registration->>'invite_hash'
     and revoked_at is null and used_at is null;
  if not found then
    raise exception 'Invalid or used community invite';
  end if;

  insert into public.community_profiles (user_id, username, nickname)
    values (new.id, login_name, nickname_value);
  return new;
end;
$$;

revoke all on function public.create_community_profile() from public, anon, authenticated;

commit;
