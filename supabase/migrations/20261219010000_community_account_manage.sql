begin;

-- ============================================================
-- 社区账号：我的社区曲谱与删除
-- ============================================================

create function public.list_my_community_scores()
returns table (
  id uuid,
  short_id text,
  title text,
  version integer,
  updated_at timestamptz,
  tags text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  select score.id, score.short_id, score.title, score.version, score.updated_at, score.tags
  from public.community_scores score
  where score.owner_id = auth.uid()
  order by score.updated_at desc, score.id desc;
$$;

revoke all on function public.list_my_community_scores() from public, anon, authenticated;
grant execute on function public.list_my_community_scores() to authenticated;

create function public.delete_community_score(target_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;

  delete from public.community_scores
   where id = target_id and owner_id = publisher;
  return found;
end;
$$;

revoke all on function public.delete_community_score(uuid) from public, anon, authenticated;
grant execute on function public.delete_community_score(uuid) to authenticated;

-- ============================================================
-- 练习数据可选分享：按社区账号跨设备聚合
-- ============================================================

-- 行存在表示该社区账号已开启练习数据分享；关闭时删除该行并级联清理所有设备数据。
create table public.community_practice_shares (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.community_practice_devices (
  user_id uuid not null references public.community_practice_shares(user_id) on delete cascade,
  device_id uuid not null,
  last_practiced_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, device_id)
);

create table public.community_practice_daily (
  user_id uuid not null,
  device_id uuid not null,
  practice_date date not null,
  practice_count integer not null check (practice_count > 0 and practice_count <= 1000000),
  duration_seconds integer not null check (duration_seconds >= 0 and duration_seconds <= 86400),
  primary key (user_id, device_id, practice_date),
  foreign key (user_id, device_id)
    references public.community_practice_devices(user_id, device_id)
    on delete cascade
);

alter table public.community_practice_shares enable row level security;
alter table public.community_practice_devices enable row level security;
alter table public.community_practice_daily enable row level security;

revoke all on public.community_practice_shares, public.community_practice_devices, public.community_practice_daily
  from public, anon, authenticated;

-- 只返回聚合结果，不暴露其他账号的原始设备或每日记录。
create function public.community_practice_sharing_summary(target_user uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'enabled', exists (
      select 1 from public.community_practice_shares where user_id = target_user
    ),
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
$$;

revoke all on function public.community_practice_sharing_summary(uuid) from public, anon, authenticated;

-- 校验并原子替换单台设备的每日汇总，返回账号级聚合结果。
create function public.community_practice_replace_days(
  target_user uuid,
  p_device_id uuid,
  p_last_practiced_at timestamptz,
  p_days jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  day_entry record;
  day_item jsonb;
  raw_date text;
  parsed_date date;
  parsed_count integer;
  parsed_duration integer;
  seen_dates text[] := '{}'::text[];
begin
  if p_device_id is null then
    raise exception 'Invalid practice device' using errcode = '22023';
  end if;
  if p_last_practiced_at is not null and (
    p_last_practiced_at < timestamptz '2000-01-01 00:00:00+00'
    or p_last_practiced_at > now() + interval '1 day'
  ) then
    raise exception 'Invalid last practiced time' using errcode = '22023';
  end if;
  if p_days is null or jsonb_typeof(p_days) <> 'array' then
    raise exception 'Invalid practice days' using errcode = '22023';
  end if;
  if jsonb_array_length(p_days) > 3660 then
    raise exception 'Too many practice days' using errcode = '22023';
  end if;

  insert into public.community_practice_devices (user_id, device_id, last_practiced_at, updated_at)
    values (target_user, p_device_id, p_last_practiced_at, now())
  on conflict (user_id, device_id) do update
    set last_practiced_at = excluded.last_practiced_at,
        updated_at = now();

  -- 同一设备重复同步时整批替换该设备自己的记录，不累加、不影响其他设备。
  delete from public.community_practice_daily
   where user_id = target_user and device_id = p_device_id;

  for day_entry in select elem as item from jsonb_array_elements(p_days) as entries(elem) loop
    day_item := day_entry.item;
    if jsonb_typeof(day_item) <> 'object' then
      raise exception 'Invalid practice day' using errcode = '22023';
    end if;

    raw_date := day_item->>'date';
    if raw_date is null or raw_date !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'Invalid practice date' using errcode = '22023';
    end if;
    begin
      parsed_date := raw_date::date;
    exception when others then
      raise exception 'Invalid practice date' using errcode = '22023';
    end;
    if to_char(parsed_date, 'YYYY-MM-DD') <> raw_date then
      raise exception 'Invalid practice date' using errcode = '22023';
    end if;
    if parsed_date < date '2000-01-01'
       or parsed_date > (now() at time zone 'UTC')::date + 1 then
      raise exception 'Practice date out of range' using errcode = '22023';
    end if;
    if raw_date = any(seen_dates) then
      raise exception 'Duplicate practice date' using errcode = '22023';
    end if;
    seen_dates := array_append(seen_dates, raw_date);

    begin
      parsed_count := (day_item->>'practice_count')::integer;
      parsed_duration := (day_item->>'duration_seconds')::integer;
    exception when others then
      raise exception 'Invalid practice entry' using errcode = '22023';
    end;
    if parsed_count is null or parsed_count < 1 or parsed_count > 1000000
       or parsed_duration is null or parsed_duration < 0 or parsed_duration > 86400 then
      raise exception 'Invalid practice entry' using errcode = '22023';
    end if;

    insert into public.community_practice_daily (
      user_id, device_id, practice_date, practice_count, duration_seconds
    ) values (
      target_user, p_device_id, parsed_date, parsed_count, parsed_duration
    );
  end loop;

  update public.community_practice_shares
     set updated_at = now()
   where user_id = target_user;

  return public.community_practice_sharing_summary(target_user);
end;
$$;

revoke all on function public.community_practice_replace_days(uuid, uuid, timestamptz, jsonb)
  from public, anon, authenticated;

create function public.get_community_practice_sharing()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null or not exists (
    select 1 from public.community_profiles where user_id = viewer
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  return public.community_practice_sharing_summary(viewer);
end;
$$;

revoke all on function public.get_community_practice_sharing() from public, anon, authenticated;
grant execute on function public.get_community_practice_sharing() to authenticated;

create function public.set_community_practice_sharing(
  share_enabled boolean,
  p_device_id uuid default null,
  p_last_practiced_at timestamptz default null,
  p_days jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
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
    delete from public.community_practice_shares where user_id = viewer;
    return public.community_practice_sharing_summary(viewer);
  end if;

  if p_device_id is null then
    raise exception 'Invalid practice device' using errcode = '22023';
  end if;

  insert into public.community_practice_shares (user_id)
    values (viewer)
  on conflict (user_id) do update
    set updated_at = now();

  return public.community_practice_replace_days(
    viewer, p_device_id, p_last_practiced_at, coalesce(p_days, '[]'::jsonb)
  );
end;
$$;

revoke all on function public.set_community_practice_sharing(boolean, uuid, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.set_community_practice_sharing(boolean, uuid, timestamptz, jsonb)
  to authenticated;

create function public.sync_community_practice_stats(
  p_device_id uuid,
  p_last_practiced_at timestamptz default null,
  p_days jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null or not exists (
    select 1 from public.community_profiles where user_id = viewer
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;

  if not exists (select 1 from public.community_practice_shares where user_id = viewer) then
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

commit;
