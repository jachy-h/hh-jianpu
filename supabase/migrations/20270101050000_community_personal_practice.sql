begin;

-- ============================================================
-- 个人练习私有存储：按社区账号同步个人日历与时长
--
-- 公共统计（community_practice_events / community_practice_daily）继续
-- 负责公开汇总；个人练习使用独立的表和修订号流，不随关闭社区统计清理。
-- 会话 ID 的归属仍登记在 community_practice_events(id, user_id)，
-- 两条写入路径共用同一归属裁决，避免同一会话被两个账号认领。
-- ============================================================

create table public.community_personal_practice_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  next_revision bigint not null default 1 check (next_revision > 0),
  public_events_migrated boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.community_personal_practice_events (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,128}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  practice_date date not null,
  practiced_at timestamptz not null,
  duration_seconds integer check (duration_seconds is null or duration_seconds between 0 and 86400),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now(),
  unique (user_id, revision)
);

create index community_personal_practice_events_user_revision_idx
  on public.community_personal_practice_events (user_id, revision);

create table public.community_personal_practice_legacy_days (
  user_id uuid not null references auth.users(id) on delete cascade,
  practice_date date not null,
  practice_count integer not null check (practice_count >= 1 and practice_count <= 1000000),
  duration_seconds integer check (duration_seconds is null or duration_seconds between 0 and 86400),
  revision bigint not null check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, practice_date),
  unique (user_id, revision)
);

create index community_personal_practice_legacy_days_user_revision_idx
  on public.community_personal_practice_legacy_days (user_id, revision);

alter table public.community_personal_practice_accounts enable row level security;
alter table public.community_personal_practice_events enable row level security;
alter table public.community_personal_practice_legacy_days enable row level security;

revoke all on
  public.community_personal_practice_accounts,
  public.community_personal_practice_events,
  public.community_personal_practice_legacy_days
  from public, anon, authenticated;

-- 个人批量写入：返回服务端已确认归属的会话 ID 与冲突的会话 ID（不含账号资料）。
create function public.sync_community_personal_practice(
  p_account_id uuid,
  p_events jsonb default '[]'::jsonb,
  p_legacy_days jsonb default '[]'::jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  utc_today date := (now() at time zone 'UTC')::date;
  next_rev bigint;
  migrated boolean;
  owner uuid;
  existing_event public.community_personal_practice_events%rowtype;
  existing_legacy public.community_personal_practice_legacy_days%rowtype;
  public_event record;
  event_row record;
  legacy_row record;
  new_date date;
  new_at timestamptz;
  new_duration integer;
  new_count integer;
  accepted_ids text[] := '{}'::text[];
  conflicted_ids text[] := '{}'::text[];
begin
  if viewer is null or p_account_id is distinct from viewer
     or not exists (select 1 from public.community_profiles where user_id = viewer) then
    raise exception 'Community account changed' using errcode = '42501';
  end if;

  if p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception 'Invalid personal practice events' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) > 5000 then
    raise exception 'Too many personal practice events' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_events) as event(
      id text, date date, practiced_at timestamptz, duration_seconds integer
    )
    where event.id is null or event.id !~ '^[A-Za-z0-9_-]{1,128}$'
       or event.date is null or event.date not between date '2000-01-01' and utc_today + 2
       or event.practiced_at is null
       or event.practiced_at not between timestamptz '2000-01-01 00:00:00+00' and now() + interval '1 day'
       or abs(event.date - (event.practiced_at at time zone 'UTC')::date) > 1
       or (event.duration_seconds is not null
           and event.duration_seconds not between 0 and 86400)
  ) then
    raise exception 'Invalid personal practice event' using errcode = '22023';
  end if;

  if p_legacy_days is null or jsonb_typeof(p_legacy_days) <> 'array' then
    raise exception 'Invalid personal legacy days' using errcode = '22023';
  end if;
  if jsonb_array_length(p_legacy_days) > 3660 then
    raise exception 'Too many personal legacy days' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_legacy_days) as day(
      date date, practice_count integer, duration_seconds integer
    )
    where day.date is null or day.date not between date '2000-01-01' and utc_today + 2
       or day.practice_count is null or day.practice_count not between 1 and 1000000
       or (day.duration_seconds is not null
           and day.duration_seconds not between 0 and 86400)
  ) then
    raise exception 'Invalid personal legacy day' using errcode = '22023';
  end if;
  if (
    select count(*) <> count(distinct day.date)
      from jsonb_to_recordset(p_legacy_days) as day(date date)
  ) then
    raise exception 'Duplicate personal legacy day' using errcode = '22023';
  end if;

  insert into public.community_personal_practice_accounts (user_id)
    values (viewer)
  on conflict (user_id) do nothing;
  select accounts.next_revision, accounts.public_events_migrated
    into next_rev, migrated
    from public.community_personal_practice_accounts accounts
   where accounts.user_id = viewer
   for update;

  -- 首次同步时把本人仍有效的公开社区事件补入个人存储。
  -- 沿用原 ID 与已有服务端日期；仅剩归属的空行不能恢复内容。
  if not migrated then
    for public_event in
      select events.id, events.practice_date, events.practiced_at, events.duration_seconds
        from public.community_practice_events events
       where events.user_id = viewer
         and events.practice_date is not null
         and events.practiced_at is not null
       order by events.practice_date, events.practiced_at, events.id
    loop
      select * into existing_event
        from public.community_personal_practice_events events
       where events.id = public_event.id
       for update;
      if found then
        if existing_event.user_id = viewer then
          new_date := coalesce(existing_event.practice_date, public_event.practice_date);
          new_at := coalesce(existing_event.practiced_at, public_event.practiced_at);
          new_duration := greatest(existing_event.duration_seconds, public_event.duration_seconds);
          if new_date is distinct from existing_event.practice_date
             or new_at is distinct from existing_event.practiced_at
             or new_duration is distinct from existing_event.duration_seconds then
            update public.community_personal_practice_events
               set practice_date = new_date,
                   practiced_at = new_at,
                   duration_seconds = new_duration,
                   revision = next_rev,
                   updated_at = now()
             where id = existing_event.id;
            next_rev := next_rev + 1;
          end if;
        end if;
      else
        insert into public.community_personal_practice_events (
          id, user_id, practice_date, practiced_at, duration_seconds, revision
        ) values (
          public_event.id, viewer, public_event.practice_date, public_event.practiced_at,
          public_event.duration_seconds, next_rev
        );
        next_rev := next_rev + 1;
      end if;
    end loop;
    migrated := true;
  end if;

  for event_row in
    select (elem->>'id') as id,
           (elem->>'date')::date as practice_date,
           (elem->>'practiced_at')::timestamptz as practiced_at,
           (elem->>'duration_seconds')::integer as duration_seconds
      from jsonb_array_elements(p_events) with ordinality as entries(elem, ord)
     order by ord
  loop
    -- 归属层登记与裁决：已有其他账号的 ID 一律跳过，不改写原归属。
    insert into public.community_practice_events (id, user_id)
      values (event_row.id, viewer)
    on conflict (id) do nothing;
    select events.user_id into owner
      from public.community_practice_events events
     where events.id = event_row.id
     for update;
    if owner <> viewer then
      if not event_row.id = any(conflicted_ids) then
        conflicted_ids := array_append(conflicted_ids, event_row.id);
      end if;
      continue;
    end if;

    select * into existing_event
      from public.community_personal_practice_events events
     where events.id = event_row.id
     for update;
    if found then
      if existing_event.user_id <> viewer then
        if not event_row.id = any(conflicted_ids) then
          conflicted_ids := array_append(conflicted_ids, event_row.id);
        end if;
        continue;
      end if;
      -- 首次有效日期与练习时间固定，后续补写时长只增不减。
      new_date := existing_event.practice_date;
      new_at := existing_event.practiced_at;
      new_duration := greatest(existing_event.duration_seconds, event_row.duration_seconds);
      if new_duration is distinct from existing_event.duration_seconds then
        update public.community_personal_practice_events
           set duration_seconds = new_duration,
               revision = next_rev,
               updated_at = now()
         where id = existing_event.id;
        next_rev := next_rev + 1;
      end if;
    else
      insert into public.community_personal_practice_events (
        id, user_id, practice_date, practiced_at, duration_seconds, revision
      ) values (
        event_row.id, viewer, event_row.practice_date, event_row.practiced_at,
        event_row.duration_seconds, next_rev
      );
      next_rev := next_rev + 1;
    end if;
    if not event_row.id = any(accepted_ids) then
      accepted_ids := array_append(accepted_ids, event_row.id);
    end if;
  end loop;

  for legacy_row in
    select (elem->>'date')::date as practice_date,
           (elem->>'practice_count')::integer as practice_count,
           (elem->>'duration_seconds')::integer as duration_seconds
      from jsonb_array_elements(p_legacy_days) with ordinality as entries(elem, ord)
     order by ord
  loop
    select * into existing_legacy
      from public.community_personal_practice_legacy_days legacy
     where legacy.user_id = viewer
       and legacy.practice_date = legacy_row.practice_date
     for update;
    if found then
      new_count := greatest(existing_legacy.practice_count, legacy_row.practice_count);
      if existing_legacy.duration_seconds is null then
        new_duration := legacy_row.duration_seconds;
      elsif legacy_row.duration_seconds is null then
        new_duration := existing_legacy.duration_seconds;
      else
        new_duration := greatest(existing_legacy.duration_seconds, legacy_row.duration_seconds);
      end if;
      if new_count is distinct from existing_legacy.practice_count
         or new_duration is distinct from existing_legacy.duration_seconds then
        update public.community_personal_practice_legacy_days
           set practice_count = new_count,
               duration_seconds = new_duration,
               revision = next_rev,
               updated_at = now()
         where user_id = viewer and practice_date = existing_legacy.practice_date;
        next_rev := next_rev + 1;
      end if;
    else
      insert into public.community_personal_practice_legacy_days (
        user_id, practice_date, practice_count, duration_seconds, revision
      ) values (
        viewer, legacy_row.practice_date, legacy_row.practice_count,
        legacy_row.duration_seconds, next_rev
      );
      next_rev := next_rev + 1;
    end if;
  end loop;

  update public.community_personal_practice_accounts
     set next_revision = next_rev,
         public_events_migrated = migrated,
         updated_at = now()
   where user_id = viewer;

  return jsonb_build_object(
    'accepted_ids', to_jsonb(accepted_ids),
    'conflicted_ids', to_jsonb(conflicted_ids),
    'conflicted_count', coalesce(array_length(conflicted_ids, 1), 0)
  );
end;
$$;

revoke all on function public.sync_community_personal_practice(uuid, jsonb, jsonb)
  from public, anon, authenticated;
grant execute on function public.sync_community_personal_practice(uuid, jsonb, jsonb)
  to authenticated;

-- 个人分页读取：按账号内递增修订号返回新增与更新，游标只在客户端落盘后推进。
create function public.get_community_personal_practice(
  p_account_id uuid,
  p_after_revision bigint default 0,
  p_limit integer default 1000
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  result jsonb;
begin
  if viewer is null or p_account_id is distinct from viewer
     or not exists (select 1 from public.community_profiles where user_id = viewer) then
    raise exception 'Community account changed' using errcode = '42501';
  end if;
  if p_after_revision is null or p_after_revision < 0 then
    raise exception 'Invalid practice revision cursor' using errcode = '22023';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 5000 then
    raise exception 'Invalid practice page size' using errcode = '22023';
  end if;

  with combined as (
    select
      events.revision,
      'event'::text as kind,
      jsonb_build_object(
        'id', events.id,
        'practice_date', events.practice_date,
        'practiced_at', events.practiced_at,
        'duration_seconds', events.duration_seconds,
        'revision', events.revision
      ) as item
    from public.community_personal_practice_events events
    where events.user_id = viewer
      and events.revision > p_after_revision
    union all
    select
      legacy.revision,
      'legacy'::text as kind,
      jsonb_build_object(
        'practice_date', legacy.practice_date,
        'practice_count', legacy.practice_count,
        'duration_seconds', legacy.duration_seconds,
        'revision', legacy.revision
      ) as item
    from public.community_personal_practice_legacy_days legacy
    where legacy.user_id = viewer
      and legacy.revision > p_after_revision
  ),
  fetched as (
    select combined.revision, combined.kind, combined.item
      from combined
     order by combined.revision
     limit p_limit + 1
  ),
  page as (
    select fetched.revision, fetched.kind, fetched.item
      from fetched
     order by fetched.revision
     limit p_limit
  )
  select jsonb_build_object(
    'events', coalesce((
      select jsonb_agg(page.item order by page.revision)
        from page
       where page.kind = 'event'
    ), '[]'::jsonb),
    'legacy_days', coalesce((
      select jsonb_agg(page.item order by page.revision)
        from page
       where page.kind = 'legacy'
    ), '[]'::jsonb),
    'cursor', coalesce((select max(page.revision) from page), p_after_revision),
    'has_more', (select count(*) > p_limit from fetched)
  ) into result;

  return result;
end;
$$;

revoke all on function public.get_community_personal_practice(uuid, bigint, integer)
  from public, anon, authenticated;
grant execute on function public.get_community_personal_practice(uuid, bigint, integer)
  to authenticated;

commit;
