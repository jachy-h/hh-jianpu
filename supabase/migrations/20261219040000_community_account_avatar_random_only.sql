begin;

-- ============================================================
-- 移除内置头像，仅保留 xxapi 随机头像 URL
-- ============================================================

drop function if exists public.update_community_avatar(text);

alter table public.community_profiles
  drop constraint if exists community_profiles_avatar_key_check;
alter table public.community_profiles
  drop column if exists avatar_key;

create or replace function public.get_community_account_profile()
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
    'avatar_url', profile.avatar_url
  );
end;
$$;

revoke all on function public.get_community_account_profile() from public, anon, authenticated;
grant execute on function public.get_community_account_profile() to authenticated;

create or replace function public.update_community_avatar_url(new_avatar_url text)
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
  if new_avatar_url is null
     or char_length(new_avatar_url) > 300
     or new_avatar_url !~ '^https://images\.xxapi\.cn/images/head/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp)$' then
    raise exception 'Invalid community avatar url' using errcode = '22023';
  end if;

  update public.community_profiles
     set avatar_url = new_avatar_url
   where user_id = viewer
   returning avatar_url into saved;
  return saved;
end;
$$;

revoke all on function public.update_community_avatar_url(text) from public, anon, authenticated;
grant execute on function public.update_community_avatar_url(text) to authenticated;

commit;
