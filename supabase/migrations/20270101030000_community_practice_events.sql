begin;

-- 认领保留会话 ID 与归属。关闭分享时清除统计字段，保留归属以免另一账号认领。
create table public.community_practice_events (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,128}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  practice_date date,
  practiced_at timestamptz,
  duration_seconds integer check (duration_seconds between 0 and 86400),
  score_id uuid references public.community_scores(id) on delete set null
);

create index community_practice_events_user_date_idx
  on public.community_practice_events (user_id, practice_date);

create table public.community_practice_migrated_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_id uuid not null,
  primary key (user_id, device_id)
);

alter table public.community_practice_events enable row level security;
alter table public.community_practice_migrated_devices enable row level security;
revoke all on public.community_practice_events, public.community_practice_migrated_devices
  from public, anon, authenticated;

-- 保留旧客户端接口。升级过的设备不能再用旧快照覆盖同一设备的历史。
alter function public.community_practice_replace_days(uuid, uuid, timestamptz, jsonb)
  rename to community_practice_replace_legacy_days;
alter function public.community_practice_replace_scores(uuid, uuid, jsonb)
  rename to community_practice_replace_legacy_scores;

create function public.community_practice_legacy_device_writable(target_user uuid, target_device uuid)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  sharing_enabled boolean;
begin
  select enabled into sharing_enabled from public.community_practice_shares where user_id = target_user for update;
  return coalesce(sharing_enabled, false)
    and target_device <> '00000000-0000-0000-0000-000000000000'::uuid
    and not exists (
      select 1 from public.community_practice_migrated_devices
       where user_id = target_user and device_id = target_device
    );
end;
$$;

create function public.community_practice_replace_days(
  target_user uuid, p_device_id uuid, p_last_practiced_at timestamptz, p_days jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.community_practice_legacy_device_writable(target_user, p_device_id) then
    return public.community_practice_sharing_summary(target_user);
  end if;
  return public.community_practice_replace_legacy_days(target_user, p_device_id, p_last_practiced_at, p_days);
end;
$$;

create function public.community_practice_replace_scores(target_user uuid, p_device_id uuid, p_scores jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if public.community_practice_legacy_device_writable(target_user, p_device_id) then
    perform public.community_practice_replace_legacy_scores(target_user, p_device_id, p_scores);
  end if;
end;
$$;

create function public.clear_community_practice_event_data()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not new.enabled then
    update public.community_practice_events
       set practice_date = null, practiced_at = null, duration_seconds = null, score_id = null
     where user_id = new.user_id and practice_date is not null;
    delete from public.community_practice_devices where user_id = new.user_id;
  end if;
  return new;
end;
$$;

create trigger clear_community_practice_event_data
  after update of enabled on public.community_practice_shares
  for each row execute function public.clear_community_practice_event_data();

revoke all on function public.community_practice_legacy_device_writable(uuid, uuid),
  public.community_practice_replace_days(uuid, uuid, timestamptz, jsonb),
  public.community_practice_replace_scores(uuid, uuid, jsonb),
  public.clear_community_practice_event_data()
  from public, anon, authenticated;

create function public.sync_community_practice_events(
  p_account_id uuid,
  p_device_id uuid,
  p_events jsonb,
  p_legacy_days jsonb,
  p_enabled boolean default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  account_events_device constant uuid := '00000000-0000-0000-0000-000000000000';
  sharing_enabled boolean;
  last_practice timestamptz;
  utc_today date := (now() at time zone 'UTC')::date;
begin
  if viewer is null or p_account_id is distinct from viewer
     or not exists (select 1 from public.community_profiles where user_id = viewer) then
    raise exception 'Community account changed' using errcode = '42501';
  end if;
  if p_device_id is null or p_device_id = account_events_device then
    raise exception 'Invalid practice device' using errcode = '22023';
  end if;

  select enabled into sharing_enabled from public.community_practice_shares where user_id = viewer for update;
  if p_enabled is false then
    return public.set_community_practice_sharing(false, p_device_id, null, '[]'::jsonb);
  end if;
  if p_enabled is true and not sharing_enabled then
    update public.community_practice_shares set enabled = true, updated_at = now() where user_id = viewer;
    sharing_enabled := true;
  end if;
  if not coalesce(sharing_enabled, false) then
    return public.community_practice_sharing_summary(viewer);
  end if;

  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception 'Invalid practice events' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) > 20000 or exists (
    select 1 from jsonb_to_recordset(p_events) as event(
      id text, date date, practiced_at timestamptz, duration_seconds integer
    )
    where event.id is null or event.id !~ '^[A-Za-z0-9_-]{1,128}$'
       or event.date is null or event.date not between date '2000-01-01' and utc_today + 2
       or event.practiced_at is null or event.practiced_at not between timestamptz '2000-01-01 00:00:00+00' and now() + interval '1 day'
       or abs(event.date - (event.practiced_at at time zone 'UTC')::date) > 1
       or event.duration_seconds is null or event.duration_seconds not between 0 and 86400
  ) then
    raise exception 'Invalid practice event' using errcode = '22023';
  end if;

  insert into public.community_practice_events as owned (id, user_id, practice_date, practiced_at, duration_seconds, score_id)
    select event.id, viewer, event.date, event.practiced_at, event.duration_seconds, score.id
      from jsonb_to_recordset(p_events) as event(
        id text, date date, practiced_at timestamptz, duration_seconds integer, score_id uuid
      )
      left join public.community_scores score on score.id = event.score_id
     order by event.id
  on conflict (id) do update
    set practice_date = coalesce(owned.practice_date, excluded.practice_date),
        practiced_at = coalesce(owned.practiced_at, excluded.practiced_at),
        duration_seconds = greatest(owned.duration_seconds, excluded.duration_seconds),
        score_id = coalesce(owned.score_id, excluded.score_id)
    where owned.user_id = viewer;

  -- 古老的每日文件无会话 ID，保留它的次数并替换同一设备升级前的汇总。
  if not exists (
    select 1 from public.community_practice_migrated_devices
    where user_id = viewer and device_id = p_device_id
  ) then
    delete from public.community_practice_devices where user_id = viewer and device_id = p_device_id;
    insert into public.community_practice_migrated_devices values (viewer, p_device_id);
  end if;

  select (max(day.date) || 'T00:00:00Z')::timestamptz into last_practice
    from jsonb_to_recordset(p_legacy_days) as day(date text);
  perform public.community_practice_replace_legacy_days(viewer, p_device_id, last_practice, p_legacy_days);

  -- 用一个内部设备保存账号级会话汇总，供现有热力图和曲谱摘要读取。
  select max(practiced_at) into last_practice from public.community_practice_events where user_id = viewer;
  insert into public.community_practice_devices (user_id, device_id, last_practiced_at)
    values (viewer, account_events_device, last_practice)
  on conflict (user_id, device_id) do update
    set last_practiced_at = excluded.last_practiced_at, updated_at = now();

  delete from public.community_practice_daily where user_id = viewer and device_id = account_events_device;
  insert into public.community_practice_daily (user_id, device_id, practice_date, practice_count, duration_seconds)
    select viewer, account_events_device, practice_date, least(count(*), 1000000),
           least(sum(duration_seconds), 86400)
      from public.community_practice_events
     where user_id = viewer and practice_date is not null
     group by practice_date;

  delete from public.community_practice_scores where user_id = viewer and device_id = account_events_device;
  insert into public.community_practice_scores (user_id, device_id, score_id, last_practiced_at)
    select viewer, account_events_device, event.score_id, max(event.practiced_at)
      from public.community_practice_events event
      join public.community_scores score on score.id = event.score_id
     where event.user_id = viewer and event.practiced_at is not null and score.hidden_at is null
     group by event.score_id;

  return public.community_practice_sharing_summary(viewer);
end;
$$;

revoke all on function public.sync_community_practice_events(uuid, uuid, jsonb, jsonb, boolean)
  from public, anon, authenticated;
grant execute on function public.sync_community_practice_events(uuid, uuid, jsonb, jsonb, boolean)
  to authenticated;

commit;
