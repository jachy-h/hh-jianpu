begin;

-- ============================================================
-- 社区统计默认开启（enabled=false 表示明确退出）
-- ============================================================

alter table public.community_practice_shares
  add column enabled boolean not null default true;

insert into public.community_practice_shares (user_id, enabled)
  select user_id, true from public.community_profiles
  on conflict (user_id) do nothing;

create function public.create_community_practice_share()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.community_practice_shares (user_id, enabled)
    values (new.user_id, true)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

revoke all on function public.create_community_practice_share() from public, anon, authenticated;

create trigger community_profiles_create_practice_share
  after insert on public.community_profiles
  for each row execute function public.create_community_practice_share();

create or replace function public.community_practice_sharing_summary(target_user uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  share_enabled boolean := coalesce((
    select enabled from public.community_practice_shares where user_id = target_user
  ), true);
begin
  if not share_enabled then
    return jsonb_build_object(
      'enabled', false,
      'practice_count', 0,
      'practice_duration_seconds', 0,
      'active_days', 0,
      'last_practiced_at', null
    );
  end if;
  return jsonb_build_object(
    'enabled', true,
    'practice_count', coalesce((
      select sum(practice_count) from public.community_practice_daily where user_id = target_user
    ), 0),
    'practice_duration_seconds', coalesce((
      select sum(duration_seconds) from public.community_practice_daily where user_id = target_user
    ), 0),
    'active_days', (
      select count(distinct practice_date) from public.community_practice_daily where user_id = target_user
    ),
    'last_practiced_at', (
      select max(last_practiced_at) from public.community_practice_devices where user_id = target_user
    )
  );
end;
$$;

revoke all on function public.community_practice_sharing_summary(uuid) from public, anon, authenticated;

create or replace function public.set_community_practice_sharing(
  share_enabled boolean,
  p_device_id uuid default null,
  p_last_practiced_at timestamptz default null,
  p_days jsonb default '[]'::jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null or not exists (
    select 1 from public.community_profiles where user_id = viewer
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if share_enabled is null then
    raise exception 'Invalid practice sharing setting' using errcode = '22023';
  end if;

  if not share_enabled then
    delete from public.community_practice_devices where user_id = viewer;
    insert into public.community_practice_shares (user_id, enabled, updated_at)
      values (viewer, false, now())
    on conflict (user_id) do update
      set enabled = false, updated_at = now();
    return public.community_practice_sharing_summary(viewer);
  end if;

  if p_device_id is null then
    raise exception 'Invalid practice device' using errcode = '22023';
  end if;

  insert into public.community_practice_shares (user_id, enabled)
    values (viewer, true)
  on conflict (user_id) do update
    set enabled = true, updated_at = now();

  return public.community_practice_replace_days(
    viewer, p_device_id, p_last_practiced_at, coalesce(p_days, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.set_community_practice_sharing(boolean, uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.set_community_practice_sharing(boolean, uuid, timestamptz, jsonb)
  to authenticated;

create or replace function public.sync_community_practice_stats(
  p_device_id uuid,
  p_last_practiced_at timestamptz default null,
  p_days jsonb default '[]'::jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null or not exists (
    select 1 from public.community_profiles where user_id = viewer
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;

  insert into public.community_practice_shares (user_id, enabled)
    values (viewer, true)
  on conflict (user_id) do nothing;

  if not (
    select enabled from public.community_practice_shares where user_id = viewer
  ) then
    return public.community_practice_sharing_summary(viewer);
  end if;
  if p_device_id is null then
    raise exception 'Invalid practice device' using errcode = '22023';
  end if;

  return public.community_practice_replace_days(
    viewer, p_device_id, p_last_practiced_at, coalesce(p_days, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.sync_community_practice_stats(uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.sync_community_practice_stats(uuid, timestamptz, jsonb)
  to authenticated;

-- ============================================================
-- 我分享的曲谱：返回源码摘要供评分入口使用
-- ============================================================

drop function public.list_my_community_scores();

create function public.list_my_community_scores()
returns table (
  id uuid,
  short_id text,
  title text,
  version integer,
  updated_at timestamptz,
  tags text[],
  source_hash text
)
language sql
stable
security definer
set search_path = ''
as $$
  select score.id, score.short_id, score.title, score.version, score.updated_at,
         score.tags, score.source_hash
  from public.community_scores score
  where score.owner_id = auth.uid()
  order by score.updated_at desc, score.id desc;
$$;

revoke all on function public.list_my_community_scores() from public, anon, authenticated;
grant execute on function public.list_my_community_scores() to authenticated;

commit;
