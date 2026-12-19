begin;

-- ============================================================
-- 社区昵称保存校验：非空、1–32 个字符、单行无控制字符，且忽略大小写与首尾空白唯一
-- ============================================================

alter table public.community_profiles
  drop constraint if exists community_profiles_nickname_check;
alter table public.community_profiles
  add constraint community_profiles_nickname_check check (
    nickname = btrim(nickname)
    and char_length(nickname) between 1 and 32
    and nickname !~ '[[:cntrl:]]'
    and strpos(nickname, chr(8232)) = 0
    and strpos(nickname, chr(8233)) = 0
  );

create unique index community_profiles_nickname_unique
  on public.community_profiles (lower(btrim(nickname)));

create or replace function public.update_community_nickname(new_nickname text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  nickname_value text := btrim(coalesce(new_nickname, ''));
  saved text;
begin
  if viewer is null or not exists (
    select 1 from public.community_profiles where user_id = viewer
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if nickname_value = ''
     or char_length(nickname_value) > 32
     or nickname_value ~ '[[:cntrl:]]'
     or strpos(nickname_value, chr(8232)) > 0
     or strpos(nickname_value, chr(8233)) > 0 then
    raise exception 'Invalid community nickname' using errcode = '22023';
  end if;

  update public.community_profiles
     set nickname = nickname_value
   where user_id = viewer
   returning nickname into saved;
  if saved is null then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  return saved;
end;
$$;

revoke all on function public.update_community_nickname(text) from public, anon, authenticated;
grant execute on function public.update_community_nickname(text) to authenticated;

commit;
