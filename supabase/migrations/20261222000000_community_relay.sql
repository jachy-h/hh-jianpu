begin;

-- ============================================================
-- 公开数据脱敏、隐藏与举报
-- ============================================================

alter table public.community_scores
  add column hidden_at timestamptz,
  add column hidden_reason text check (
    hidden_reason is null or (
      char_length(hidden_reason) between 1 and 200
      and hidden_reason !~ '[[:cntrl:]]'
    )
  );

drop policy "Community scores are publicly readable" on public.community_scores;
create policy "Visible community scores are publicly readable"
  on public.community_scores for select to anon, authenticated
  using (hidden_at is null);

drop view public.community_score_feed;

create view public.community_score_feed with (security_barrier = true) as
  select
    score.id,
    score.title,
    score.source,
    score.version,
    to_char(score.updated_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as updated_at,
    null::text as nickname,
    score.short_id,
    score.tags,
    score.source_hash,
    to_char(score.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as created_at
  from public.community_scores score
  where score.hidden_at is null;

revoke all on public.community_score_feed from public, anon, authenticated;
grant select on public.community_score_feed to anon, authenticated;

create table public.community_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users(id) on delete cascade,
  target_type text not null check (target_type in ('score', 'relay')),
  target_id uuid not null,
  reason text not null check (reason in ('spam', 'harassment', 'privacy', 'copyright', 'other')),
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);

alter table public.community_reports enable row level security;
revoke all on public.community_reports from public, anon, authenticated;

-- ============================================================
-- 同曲练法、掌声与本人回执
-- ============================================================

create table public.community_relays (
  id uuid primary key default gen_random_uuid(),
  score_id uuid not null references public.community_scores(id) on delete cascade,
  score_version integer not null check (score_version >= 1),
  owner_id uuid not null references auth.users(id) on delete cascade,
  start_measure integer not null check (start_measure >= 1),
  end_measure integer not null check (end_measure >= start_measure and end_measure <= 9999),
  speed numeric(4, 2) not null check (speed in (0.5, 0.75, 1.0, 1.25, 1.5)),
  progress text not null check (progress in ('just_started', 'still_practicing', 'section_ready')),
  parent_relay_id uuid references public.community_relays(id) on delete set null,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  practice_day date not null default ((now() at time zone 'Asia/Shanghai')::date),
  expires_at timestamptz not null default (now() + interval '30 days'),
  hidden_at timestamptz,
  check (parent_relay_id is null or parent_relay_id <> id),
  check (expires_at > created_at and expires_at <= created_at + interval '30 days'),
  unique (owner_id, score_id, practice_day),
  unique (owner_id, request_id)
);

create index community_relays_score_idx on public.community_relays (score_id, created_at desc, id desc);
create index community_relays_owner_idx on public.community_relays (owner_id, created_at desc);
create index community_relays_expires_idx on public.community_relays (expires_at);

create table public.community_practice_praises (
  relay_id uuid not null references public.community_relays(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (relay_id, user_id)
);

create table public.community_receipts_seen (
  user_id uuid primary key references auth.users(id) on delete cascade,
  seen_at timestamptz not null default now()
);

alter table public.community_relays enable row level security;
alter table public.community_practice_praises enable row level security;
alter table public.community_receipts_seen enable row level security;
revoke all on public.community_relays, public.community_practice_praises, public.community_receipts_seen
  from public, anon, authenticated;

-- 写入限流：同一身份在一分钟固定窗口内的操作次数。
create table public.community_write_limits (
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('relay_publish', 'relay_praise', 'relay_withdraw', 'content_report')),
  window_start timestamptz not null,
  count integer not null check (count > 0),
  primary key (user_id, action, window_start)
);

alter table public.community_write_limits enable row level security;
revoke all on public.community_write_limits from public, anon, authenticated;

create function public.community_consume_rate_limit(target_user uuid, action_name text, max_count integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  bucket timestamptz := date_trunc('minute', now());
  next_count integer;
begin
  insert into public.community_write_limits as limits (user_id, action, window_start, count)
    values (target_user, action_name, bucket, 1)
  on conflict (user_id, action, window_start) do update
    set count = limits.count + 1
  returning limits.count into next_count;
  if next_count > max_count then
    raise exception 'Too many requests' using errcode = '54000';
  end if;
end;
$$;

revoke all on function public.community_consume_rate_limit(uuid, text, integer) from public, anon, authenticated;

create function public.list_community_practice_relays(
  p_score_id uuid default null,
  p_limit integer default 120
) returns table (
  id uuid,
  score_id uuid,
  score_short_id text,
  score_title text,
  score_version integer,
  start_measure integer,
  end_measure integer,
  speed double precision,
  progress text,
  created_day text,
  praise_count integer,
  unanswered_recent boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  with active as (
    select
      r.id,
      r.score_id,
      s.short_id as score_short_id,
      s.title as score_title,
      r.score_version,
      r.start_measure,
      r.end_measure,
      r.speed,
      r.progress,
      r.created_at,
      (
        select count(*)::integer
        from public.community_practice_praises praise
        where praise.relay_id = r.id
      ) as praise_count
    from public.community_relays r
    join public.community_scores s on s.id = r.score_id
    where r.hidden_at is null
      and r.expires_at > now()
      and s.hidden_at is null
      and s.version = r.score_version
      and (p_score_id is null or r.score_id = p_score_id)
  )
  select
    active.id,
    active.score_id,
    active.score_short_id,
    active.score_title,
    active.score_version,
    active.start_measure,
    active.end_measure,
    active.speed::double precision,
    active.progress,
    to_char(active.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as created_day,
    active.praise_count,
    (active.praise_count = 0 and active.created_at > now() - interval '7 days') as unanswered_recent
  from active
  order by
    (active.praise_count = 0 and active.created_at > now() - interval '7 days') desc,
    active.created_at desc,
    active.id desc
  limit greatest(1, least(coalesce(p_limit, 120), 200));
$$;

revoke all on function public.list_community_practice_relays(uuid, integer) from public, anon, authenticated;
grant execute on function public.list_community_practice_relays(uuid, integer) to anon, authenticated;

create function public.list_my_community_relays()
returns table (
  id uuid,
  score_id uuid,
  score_short_id text,
  score_title text,
  score_version integer,
  start_measure integer,
  end_measure integer,
  speed double precision,
  progress text,
  created_day text,
  praise_count integer,
  expired boolean,
  current_version boolean,
  hidden boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    r.id,
    r.score_id,
    s.short_id as score_short_id,
    s.title as score_title,
    r.score_version,
    r.start_measure,
    r.end_measure,
    r.speed::double precision,
    r.progress,
    to_char(r.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as created_day,
    (
      select count(*)::integer
      from public.community_practice_praises praise
      where praise.relay_id = r.id
    ) as praise_count,
    (r.expires_at <= now()) as expired,
    (s.version = r.score_version) as current_version,
    (r.hidden_at is not null or s.hidden_at is not null) as hidden
  from public.community_relays r
  join public.community_scores s on s.id = r.score_id
  where r.owner_id = auth.uid()
  order by r.created_at desc, r.id desc
  limit 100;
$$;

revoke all on function public.list_my_community_relays() from public, anon, authenticated;
grant execute on function public.list_my_community_relays() to authenticated;

create function public.get_community_praised_relay_ids(p_relay_ids uuid[])
returns uuid[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then
    return '{}'::uuid[];
  end if;
  if p_relay_ids is null or cardinality(p_relay_ids) > 200 then
    raise exception 'Invalid relay batch' using errcode = '22023';
  end if;
  return coalesce((
    select array_agg(p.relay_id)
    from public.community_practice_praises p
    where p.user_id = viewer and p.relay_id = any(p_relay_ids)
  ), '{}'::uuid[]);
end;
$$;

revoke all on function public.get_community_praised_relay_ids(uuid[]) from public, anon, authenticated;
grant execute on function public.get_community_praised_relay_ids(uuid[]) to authenticated;

create function public.publish_community_relay(
  p_score_id uuid,
  p_score_version integer,
  p_start_measure integer,
  p_end_measure integer,
  p_speed numeric,
  p_progress text,
  p_parent_relay_id uuid,
  p_request_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  today_cn date := (now() at time zone 'Asia/Shanghai')::date;
  target_score public.community_scores%rowtype;
  parent_relay public.community_relays%rowtype;
  existing_relay public.community_relays%rowtype;
  saved_relay public.community_relays%rowtype;
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_score_id is null
     or p_score_version is null or p_score_version < 1
     or p_start_measure is null or p_end_measure is null
     or p_start_measure < 1 or p_end_measure < p_start_measure or p_end_measure > 9999
     or p_speed is null or p_speed not in (0.5, 0.75, 1.0, 1.25, 1.5)
     or p_progress is null or p_progress not in ('just_started', 'still_practicing', 'section_ready')
     or p_request_id is null then
    raise exception 'Invalid community relay' using errcode = '22023';
  end if;

  select * into existing_relay
    from public.community_relays
   where owner_id = viewer and request_id = p_request_id;
  if found then
    return jsonb_build_object(
      'status', 'published',
      'relay', jsonb_build_object(
        'id', existing_relay.id,
        'score_id', existing_relay.score_id,
        'score_short_id', (select short_id from public.community_scores where id = existing_relay.score_id),
        'score_title', (select title from public.community_scores where id = existing_relay.score_id),
        'score_version', existing_relay.score_version,
        'start_measure', existing_relay.start_measure,
        'end_measure', existing_relay.end_measure,
        'speed', existing_relay.speed::double precision,
        'progress', existing_relay.progress,
        'created_day', to_char(existing_relay.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD'),
        'praise_count', (
          select count(*)::integer from public.community_practice_praises
          where relay_id = existing_relay.id
        )
      )
    );
  end if;

  perform public.community_consume_rate_limit(viewer, 'relay_publish', 10);

  select * into target_score from public.community_scores where id = p_score_id;
  if not found or target_score.hidden_at is not null then
    return jsonb_build_object('status', 'score_missing');
  end if;
  if target_score.version <> p_score_version then
    return jsonb_build_object(
      'status', 'version_changed',
      'version', target_score.version,
      'short_id', target_score.short_id
    );
  end if;

  if p_parent_relay_id is not null then
    select * into parent_relay from public.community_relays where id = p_parent_relay_id;
    if not found
       or parent_relay.hidden_at is not null
       or parent_relay.expires_at <= now()
       or parent_relay.score_id <> p_score_id
       or parent_relay.score_version <> p_score_version
       or parent_relay.start_measure <> p_start_measure
       or parent_relay.end_measure <> p_end_measure then
      return jsonb_build_object('status', 'parent_missing');
    end if;
    if parent_relay.owner_id = viewer then
      return jsonb_build_object('status', 'own_relay');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended('relay:' || viewer::text || ':' || p_score_id::text, 0));

  select * into existing_relay
    from public.community_relays
   where owner_id = viewer and score_id = p_score_id and practice_day = today_cn;
  if found then
    return jsonb_build_object('status', 'daily_limit', 'relay_id', existing_relay.id);
  end if;

  begin
    insert into public.community_relays (
      score_id, score_version, owner_id, start_measure, end_measure,
      speed, progress, parent_relay_id, request_id, practice_day
    ) values (
      p_score_id, p_score_version, viewer, p_start_measure, p_end_measure,
      p_speed, p_progress, p_parent_relay_id, p_request_id, today_cn
    )
    returning * into saved_relay;
  exception when unique_violation then
    select * into existing_relay
      from public.community_relays
     where owner_id = viewer and request_id = p_request_id;
    if found then
      return jsonb_build_object(
        'status', 'published',
        'relay', jsonb_build_object(
          'id', existing_relay.id,
          'score_id', existing_relay.score_id,
          'score_short_id', (select short_id from public.community_scores where id = existing_relay.score_id),
          'score_title', (select title from public.community_scores where id = existing_relay.score_id),
          'score_version', existing_relay.score_version,
          'start_measure', existing_relay.start_measure,
          'end_measure', existing_relay.end_measure,
          'speed', existing_relay.speed::double precision,
          'progress', existing_relay.progress,
          'created_day', to_char(existing_relay.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD'),
          'praise_count', 0
        )
      );
    end if;
    select * into existing_relay
      from public.community_relays
     where owner_id = viewer and score_id = p_score_id and practice_day = today_cn;
    if found then
      return jsonb_build_object('status', 'daily_limit', 'relay_id', existing_relay.id);
    end if;
    raise;
  end;

  return jsonb_build_object(
    'status', 'published',
    'relay', jsonb_build_object(
      'id', saved_relay.id,
      'score_id', saved_relay.score_id,
      'score_short_id', target_score.short_id,
      'score_title', target_score.title,
      'score_version', saved_relay.score_version,
      'start_measure', saved_relay.start_measure,
      'end_measure', saved_relay.end_measure,
      'speed', saved_relay.speed::double precision,
      'progress', saved_relay.progress,
      'created_day', to_char(saved_relay.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD'),
      'praise_count', 0
    )
  );
end;
$$;

revoke all on function public.publish_community_relay(uuid, integer, integer, integer, numeric, text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.publish_community_relay(uuid, integer, integer, integer, numeric, text, uuid, uuid)
  to authenticated;

create function public.withdraw_community_relay(p_relay_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  perform public.community_consume_rate_limit(viewer, 'relay_withdraw', 20);
  delete from public.community_relays
   where id = p_relay_id and owner_id = viewer;
  return found;
end;
$$;

revoke all on function public.withdraw_community_relay(uuid) from public, anon, authenticated;
grant execute on function public.withdraw_community_relay(uuid) to authenticated;

create function public.praise_community_relay(p_relay_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  target_owner uuid;
  praise_total integer;
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_relay_id is null then
    raise exception 'Invalid community relay' using errcode = '22023';
  end if;
  perform public.community_consume_rate_limit(viewer, 'relay_praise', 60);

  select r.owner_id into target_owner
    from public.community_relays r
    join public.community_scores s on s.id = r.score_id
   where r.id = p_relay_id
     and r.hidden_at is null
     and r.expires_at > now()
     and s.hidden_at is null
     and s.version = r.score_version;
  if not found then
    return jsonb_build_object('status', 'missing');
  end if;
  if target_owner = viewer then
    return jsonb_build_object('status', 'own_relay');
  end if;

  insert into public.community_practice_praises (relay_id, user_id)
    values (p_relay_id, viewer)
  on conflict (relay_id, user_id) do nothing;

  select count(*)::integer into praise_total
    from public.community_practice_praises
   where relay_id = p_relay_id;
  return jsonb_build_object('status', 'praised', 'praise_count', praise_total);
end;
$$;

revoke all on function public.praise_community_relay(uuid) from public, anon, authenticated;
grant execute on function public.praise_community_relay(uuid) to authenticated;

create function public.unpraise_community_relay(p_relay_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  praise_total integer;
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_relay_id is null then
    raise exception 'Invalid community relay' using errcode = '22023';
  end if;
  delete from public.community_practice_praises
   where relay_id = p_relay_id and user_id = viewer;
  select count(*)::integer into praise_total
    from public.community_practice_praises
   where relay_id = p_relay_id;
  return jsonb_build_object('status', 'unpraised', 'praise_count', praise_total);
end;
$$;

revoke all on function public.unpraise_community_relay(uuid) from public, anon, authenticated;
grant execute on function public.unpraise_community_relay(uuid) to authenticated;

create function public.get_community_receipts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with viewer as (
    select auth.uid() as user_id
  ),
  seen as (
    select coalesce((
      select seen_at from public.community_receipts_seen where user_id = auth.uid()
    ), timestamptz '2000-01-01 00:00:00+00') as seen_at
  ),
  my_relays as (
    select r.*
    from public.community_relays r
    join public.community_scores s on s.id = r.score_id
    where r.owner_id = auth.uid()
      and r.hidden_at is null
      and r.expires_at > now()
      and s.hidden_at is null
      and s.version = r.score_version
  ),
  my_scores as (
    select s.*
    from public.community_scores s
    where s.owner_id = auth.uid() and s.hidden_at is null
  ),
  events as (
    select mr.score_id, praise.created_at, 'praise'::text as kind
    from my_relays mr
    join public.community_practice_praises praise on praise.relay_id = mr.id
    where praise.user_id <> auth.uid()
    union all
    select mr.score_id, child.created_at, 'relay'::text as kind
    from my_relays mr
    join public.community_relays child on child.parent_relay_id = mr.id
    join public.community_scores score on score.id = child.score_id
    where child.owner_id <> auth.uid()
      and child.hidden_at is null
      and child.expires_at > now()
      and child.score_id = mr.score_id
      and child.score_version = mr.score_version
      and score.hidden_at is null
      and score.version = child.score_version
    union all
    select ms.id, relay.created_at, 'score_relay'::text as kind
    from my_scores ms
    join public.community_relays relay on relay.score_id = ms.id
    where relay.owner_id <> auth.uid()
      and relay.hidden_at is null
      and relay.expires_at > now()
      and relay.score_version = ms.version
  ),
  aggregated as (
    select
      score_id,
      (count(*) filter (where kind = 'relay'))::integer as relayed_count,
      (count(*) filter (where kind = 'praise'))::integer as praised_count,
      (count(*) filter (where kind = 'score_relay'))::integer as score_relay_count,
      (count(*) filter (where created_at > (select seen_at from seen)))::integer as unread_count,
      max(created_at) as latest_at
    from events
    group by score_id
  ),
  current_relays as (
    select score_id, score_version, start_measure, end_measure, speed, progress, created_at, id, owner_id
    from public.community_relays
    where hidden_at is null and expires_at > now()
  ),
  focused as (
    select
      a.score_id,
      coalesce(
        (
          select jsonb_build_object(
            'start_measure', r.start_measure,
            'end_measure', r.end_measure,
            'speed', r.speed::double precision,
            'progress', r.progress
          )
          from current_relays r
          join public.community_scores s on s.id = r.score_id
          where r.score_id = a.score_id and r.score_version = s.version
            and r.owner_id = auth.uid()
          order by r.created_at desc, r.id desc
          limit 1
        ),
        (
          select jsonb_build_object(
            'start_measure', r.start_measure,
            'end_measure', r.end_measure,
            'speed', r.speed::double precision,
            'progress', r.progress
          )
          from current_relays r
          join public.community_scores s on s.id = r.score_id
          where r.score_id = a.score_id and r.score_version = s.version
            and r.owner_id <> auth.uid()
          order by r.created_at desc, r.id desc
          limit 1
        )
      ) as segment
    from aggregated a
  )
  select jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'score_id', a.score_id,
          'score_short_id', s.short_id,
          'score_title', s.title,
          'score_version', s.version,
          'start_measure', coalesce((f.segment->>'start_measure')::integer, null),
          'end_measure', coalesce((f.segment->>'end_measure')::integer, null),
          'speed', coalesce((f.segment->>'speed')::double precision, null),
          'progress', coalesce(f.segment->>'progress', null),
          'relayed_count', a.relayed_count,
          'praised_count', a.praised_count,
          'score_relay_count', a.score_relay_count,
          'unread_count', a.unread_count
        )
        order by (a.unread_count > 0) desc, a.latest_at desc, a.score_id desc
      )
      from aggregated a
      join public.community_scores s on s.id = a.score_id
      left join focused f on f.score_id = a.score_id
    ), '[]'::jsonb),
    'unread_count', coalesce((
      select sum(a.unread_count)::integer from aggregated a
    ), 0)
  );
$$;

revoke all on function public.get_community_receipts() from public, anon, authenticated;
grant execute on function public.get_community_receipts() to authenticated;

create function public.mark_community_receipts_seen()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into public.community_receipts_seen (user_id, seen_at)
    values (viewer, now())
  on conflict (user_id) do update set seen_at = now();
  return true;
end;
$$;

revoke all on function public.mark_community_receipts_seen() from public, anon, authenticated;
grant execute on function public.mark_community_receipts_seen() to authenticated;

create function public.report_community_content(
  p_target_type text,
  p_target_id uuid,
  p_reason text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
begin
  if viewer is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_target_type is null or p_target_type not in ('score', 'relay')
     or p_target_id is null
     or p_reason is null or p_reason not in ('spam', 'harassment', 'privacy', 'copyright', 'other') then
    raise exception 'Invalid community report' using errcode = '22023';
  end if;
  perform public.community_consume_rate_limit(viewer, 'content_report', 20);

  if p_target_type = 'score' then
    if not exists (
      select 1 from public.community_scores
      where id = p_target_id and hidden_at is null
    ) then
      return false;
    end if;
  else
    if not exists (
      select 1
      from public.community_relays r
      join public.community_scores s on s.id = r.score_id
      where r.id = p_target_id
        and r.hidden_at is null
        and r.expires_at > now()
        and s.hidden_at is null
        and s.version = r.score_version
    ) then
      return false;
    end if;
  end if;

  insert into public.community_reports (reporter_id, target_type, target_id, reason)
    values (viewer, p_target_type, p_target_id, p_reason)
  on conflict (reporter_id, target_type, target_id) do nothing;
  return true;
end;
$$;

revoke all on function public.report_community_content(text, uuid, text) from public, anon, authenticated;
grant execute on function public.report_community_content(text, uuid, text) to authenticated;

create function public.admin_moderate_community_content(
  p_target_type text,
  p_target_id uuid,
  p_hidden boolean,
  p_reason text default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
begin
  if p_target_type is null or p_target_type not in ('score', 'relay')
     or p_target_id is null or p_hidden is null then
    raise exception 'Invalid moderation request' using errcode = '22023';
  end if;
  if p_hidden then
    clean_reason := coalesce(nullif(btrim(p_reason), ''), 'moderated');
    if char_length(clean_reason) > 200 or clean_reason ~ '[[:cntrl:]]' then
      raise exception 'Invalid moderation reason' using errcode = '22023';
    end if;
  else
    clean_reason := null;
  end if;

  if p_target_type = 'score' then
    update public.community_scores
       set hidden_at = case when p_hidden then now() else null end,
           hidden_reason = clean_reason
     where id = p_target_id;
    return found;
  end if;
  update public.community_relays
     set hidden_at = case when p_hidden then now() else null end
   where id = p_target_id;
  return found;
end;
$$;

revoke all on function public.admin_moderate_community_content(text, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.admin_moderate_community_content(text, uuid, boolean, text)
  to service_role;

create function public.purge_expired_community_relays()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed integer;
begin
  delete from public.community_relays where expires_at <= now();
  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.purge_expired_community_relays() from public, anon, authenticated;
grant execute on function public.purge_expired_community_relays() to service_role;

-- ============================================================
-- 站点浏览器使用统计（独立于社区身份）
-- ============================================================

create table public.site_usage_browsers (
  id_hash text primary key check (id_hash ~ '^[0-9a-f]{64}$'),
  first_visit_date date not null,
  first_use_date date
);

alter table public.site_usage_browsers enable row level security;
revoke all on public.site_usage_browsers from public, anon, authenticated;

create function public.site_usage_browser_hash(p_browser_id uuid)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select encode(
    extensions.digest(
      convert_to('hh-jianpu:site-usage:' || p_browser_id::text, 'UTF8'),
      'sha256'
    ),
    'hex'
  );
$$;

revoke all on function public.site_usage_browser_hash(uuid) from public, anon, authenticated;

create function public.record_site_usage(p_browser_id uuid, p_event text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  today_cn date := (now() at time zone 'Asia/Shanghai')::date;
  browser_hash text;
begin
  if p_browser_id is null or p_event is null or p_event not in ('visit', 'use') then
    raise exception 'Invalid site usage event' using errcode = '22023';
  end if;
  browser_hash := public.site_usage_browser_hash(p_browser_id);
  if p_event = 'visit' then
    insert into public.site_usage_browsers (id_hash, first_visit_date)
      values (browser_hash, today_cn)
    on conflict (id_hash) do nothing;
  else
    insert into public.site_usage_browsers as browsers (id_hash, first_visit_date, first_use_date)
      values (browser_hash, today_cn, today_cn)
    on conflict (id_hash) do update
      set first_use_date = coalesce(browsers.first_use_date, excluded.first_use_date);
  end if;
  return true;
end;
$$;

revoke all on function public.record_site_usage(uuid, text) from public, anon, authenticated;
grant execute on function public.record_site_usage(uuid, text) to anon, authenticated;

create view public.site_usage_summary with (security_barrier = true) as
  select
    (now() at time zone 'Asia/Shanghai')::date as as_of_date,
    min(first_visit_date) as enabled_date,
    count(*)::bigint as visited_browsers,
    count(first_use_date)::bigint as used_browsers,
    count(*) filter (
      where first_use_date = (now() at time zone 'Asia/Shanghai')::date
    )::bigint as used_today
  from public.site_usage_browsers;

revoke all on public.site_usage_summary from public, anon, authenticated;
grant select on public.site_usage_summary to service_role;

-- ============================================================
-- 两周试运行按日汇总（仅服务端汇总，不关联浏览器统计表）
-- ============================================================

create table public.community_trial_events (
  event_date date not null,
  event text not null check (event in (
    'invite_open', 'invite_first_play', 'relay_publish_preview',
    'relay_publish_success', 'anon_session_failed', 'weekly_follow_click',
    'reminder_follow_click', 'receipt_open'
  )),
  event_count integer not null check (event_count > 0),
  primary key (event_date, event)
);

alter table public.community_trial_events enable row level security;
revoke all on public.community_trial_events from public, anon, authenticated;

create function public.record_community_trial_event(p_event text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  today_cn date := (now() at time zone 'Asia/Shanghai')::date;
begin
  if p_event is null or p_event not in (
    'invite_open', 'invite_first_play', 'relay_publish_preview',
    'relay_publish_success', 'anon_session_failed', 'weekly_follow_click',
    'reminder_follow_click', 'receipt_open'
  ) then
    raise exception 'Invalid trial event' using errcode = '22023';
  end if;
  insert into public.community_trial_events as trial (event_date, event, event_count)
    values (today_cn, p_event, 1)
  on conflict (event_date, event) do update
    set event_count = trial.event_count + 1;
  return true;
end;
$$;

revoke all on function public.record_community_trial_event(text) from public, anon, authenticated;
grant execute on function public.record_community_trial_event(text) to anon, authenticated;

create view public.community_trial_summary with (security_barrier = true) as
  with days as (
    select event_date as day from public.community_trial_events
    union
    select practice_day from public.community_relays
    union
    select (created_at at time zone 'Asia/Shanghai')::date from public.community_practice_praises
    union
    select (created_at at time zone 'Asia/Shanghai')::date from public.community_reports
  )
  select
    d.day as summary_date,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'invite_open'), 0)::bigint as invite_opens,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'invite_first_play'), 0)::bigint as invite_first_plays,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'relay_publish_preview'), 0)::bigint as relay_preview_opens,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'relay_publish_success'), 0)::bigint as relay_publish_successes,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'anon_session_failed'), 0)::bigint as anon_session_failures,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'weekly_follow_click'), 0)::bigint as weekly_follow_clicks,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'reminder_follow_click'), 0)::bigint as reminder_follow_clicks,
    coalesce((select sum(e.event_count) from public.community_trial_events e
      where e.event_date = d.day and e.event = 'receipt_open'), 0)::bigint as receipt_opens,
    (select count(*) from public.community_relays r
      where r.practice_day = d.day and r.hidden_at is null)::bigint as relays_published,
    (select count(*) from public.community_relays r
      where r.practice_day = d.day and r.hidden_at is null and r.parent_relay_id is not null)::bigint as relays_linked,
    (select count(*) from public.community_practice_praises p
      where (p.created_at at time zone 'Asia/Shanghai')::date = d.day)::bigint as praises_given,
    (select count(*) from public.community_reports rep
      where (rep.created_at at time zone 'Asia/Shanghai')::date = d.day)::bigint as reports
  from days d
  order by d.day;

revoke all on public.community_trial_summary from public, anon, authenticated;
grant select on public.community_trial_summary to service_role;

commit;
