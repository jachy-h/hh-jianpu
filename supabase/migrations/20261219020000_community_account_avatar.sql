begin;

-- ============================================================
-- 社区账号头像：内置头像 key 与读取/更新接口
-- ============================================================

alter table public.community_profiles
  add column avatar_key text;

alter table public.community_profiles
  add constraint community_profiles_avatar_key_check
  check (
    avatar_key is null
    or avatar_key in (
      'moon_xiao', 'bamboo', 'note', 'cat',
      'cloud', 'harmonica', 'mountain', 'starlight'
    )
  );

create function public.get_community_account_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  profile public.community_profiles%rowtype;
begin
  if viewer is null then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  select * into profile from public.community_profiles where user_id = viewer;
  if not found then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'nickname', profile.nickname,
    'avatar_key', profile.avatar_key
  );
end;
$$;

revoke all on function public.get_community_account_profile() from public, anon, authenticated;
grant execute on function public.get_community_account_profile() to authenticated;

create function public.update_community_avatar(new_avatar text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  saved text;
begin
  if viewer is null or not exists (
    select 1 from public.community_profiles where user_id = viewer
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if new_avatar is null or new_avatar not in (
    'moon_xiao', 'bamboo', 'note', 'cat',
    'cloud', 'harmonica', 'mountain', 'starlight'
  ) then
    raise exception 'Invalid community avatar' using errcode = '22023';
  end if;

  update public.community_profiles
     set avatar_key = new_avatar
   where user_id = viewer
   returning avatar_key into saved;
  return saved;
end;
$$;

revoke all on function public.update_community_avatar(text) from public, anon, authenticated;
grant execute on function public.update_community_avatar(text) to authenticated;

commit;
