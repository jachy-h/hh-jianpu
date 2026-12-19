begin;

-- ============================================================
-- 社区曲谱练习摘要：按社区曲谱记录最近练习时间并公开练习者摘要
-- ============================================================

create table public.community_practice_scores (
  user_id uuid not null,
  device_id uuid not null,
  score_id uuid not null references public.community_scores(id) on delete cascade,
  last_practiced_at timestamptz not null,
  primary key (user_id, device_id, score_id),
  foreign key (user_id, device_id)
    references public.community_practice_devices(user_id, device_id)
    on delete cascade
);

create index community_practice_scores_score_idx
  on public.community_practice_scores (score_id, user_id, last_practiced_at desc);

alter table public.community_practice_scores enable row level security;
revoke all on public.community_practice_scores from public, anon, authenticated;

-- 校验并整批替换单台设备的按曲谱练习时间；隐藏或已删除曲谱静默跳过。
create function public.community_practice_replace_scores(
  target_user uuid,
  p_device_id uuid,
  p_scores jsonb
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  score_entry record;
  score_item jsonb;
  raw_score_id text;
  parsed_score_id uuid;
  raw_practiced_at text;
  parsed_practiced_at timestamptz;
  seen_scores uuid[] := '{}'::uuid[];
begin
  if p_device_id is null then
    raise exception 'Invalid practice device' using errcode = '22023';
  end if;
  if p_scores is null or jsonb_typeof(p_scores) <> 'array' then
    raise exception 'Invalid score practice list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_scores) > 2000 then
    raise exception 'Too many score practice entries' using errcode = '22023';
  end if;

  insert into public.community_practice_devices (user_id, device_id, last_practiced_at, updated_at)
    values (target_user, p_device_id, null, now())
  on conflict (user_id, device_id) do update
    set updated_at = now();

  -- 同一设备重复同步时整批替换该设备自己的按曲谱记录，不影响其他设备。
  delete from public.community_practice_scores
   where user_id = target_user and device_id = p_device_id;

  for score_entry in select elem as item from jsonb_array_elements(p_scores) as entries(elem) loop
    score_item := score_entry.item;
    if jsonb_typeof(score_item) <> 'object' then
      raise exception 'Invalid score practice entry' using errcode = '22023';
    end if;

    raw_score_id := score_item->>'score_id';
    if raw_score_id is null
       or raw_score_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid practice score id' using errcode = '22023';
    end if;
    parsed_score_id := raw_score_id::uuid;
    if parsed_score_id = any(seen_scores) then
      raise exception 'Duplicate practice score' using errcode = '22023';
    end if;
    seen_scores := array_append(seen_scores, parsed_score_id);

    raw_practiced_at := score_item->>'last_practiced_at';
    if raw_practiced_at is null then
      raise exception 'Invalid practice time' using errcode = '22023';
    end if;
    begin
      parsed_practiced_at := raw_practiced_at::timestamptz;
    exception when others then
      raise exception 'Invalid practice time' using errcode = '22023';
    end;
    if parsed_practiced_at < timestamptz '2000-01-01 00:00:00+00'
       or parsed_practiced_at > now() + interval '1 day' then
      raise exception 'Practice time out of range' using errcode = '22023';
    end if;

    insert into public.community_practice_scores (user_id, device_id, score_id, last_practiced_at)
    select target_user, p_device_id, score.id, parsed_practiced_at
      from public.community_scores score
     where score.id = parsed_score_id
       and score.hidden_at is null
    on conflict (user_id, device_id, score_id) do update
      set last_practiced_at = greatest(
        public.community_practice_scores.last_practiced_at,
        excluded.last_practiced_at
      );
  end loop;
end;
$$;

revoke all on function public.community_practice_replace_scores(uuid, uuid, jsonb)
  from public, anon, authenticated;

create function public.sync_community_practice_scores(
  p_device_id uuid,
  p_scores jsonb default '[]'::jsonb
) returns boolean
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

  insert into public.community_practice_shares (user_id, enabled)
    values (viewer, true)
  on conflict (user_id) do nothing;

  if not (
    select enabled from public.community_practice_shares where user_id = viewer
  ) then
    return false;
  end if;

  perform public.community_practice_replace_scores(
    viewer, p_device_id, coalesce(p_scores, '[]'::jsonb)
  );
  return true;
end;
$$;

revoke all on function public.sync_community_practice_scores(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.sync_community_practice_scores(uuid, jsonb)
  to authenticated;

-- 批量读取公开摘要：最多 60 首可见曲谱；仅统计启用社区统计的账号，
-- 返回人数、最近 3 位练习者头像/昵称与该曲谱最近一次练习时间。
create function public.get_community_score_practice_summaries(p_score_ids uuid[])
returns table (
  score_id uuid,
  participant_count integer,
  participant_avatars text[],
  participant_nicknames text[],
  last_practiced_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_score_ids is null then
    return;
  end if;
  if cardinality(p_score_ids) > 60 then
    raise exception 'Too many score ids' using errcode = '22023';
  end if;

  return query
  with requested as (
    select score.id
      from public.community_scores score
     where score.id = any(p_score_ids)
       and score.hidden_at is null
  ),
  participant_latest as (
    select practice.score_id,
           practice.user_id,
           max(practice.last_practiced_at) as last_practiced_at
      from public.community_practice_scores practice
      join public.community_practice_shares shares
        on shares.user_id = practice.user_id
       and shares.enabled = true
      join requested
        on requested.id = practice.score_id
     group by practice.score_id, practice.user_id
  ),
  totals as (
    select participant_latest.score_id,
           count(*)::integer as participant_count,
           max(participant_latest.last_practiced_at) as last_practiced_at
      from participant_latest
     group by participant_latest.score_id
  ),
  ranked as (
    select participant_latest.score_id,
           profile.avatar_url,
           profile.nickname,
           row_number() over (
             partition by participant_latest.score_id
             order by participant_latest.last_practiced_at desc, participant_latest.user_id asc
           ) as participant_rank
      from participant_latest
      left join public.community_profiles profile
        on profile.user_id = participant_latest.user_id
  ),
  profile_arrays as (
    select ranked.score_id,
           array_agg(ranked.avatar_url order by ranked.participant_rank)
             filter (where ranked.participant_rank <= 3) as participant_avatars,
           array_agg(ranked.nickname order by ranked.participant_rank)
             filter (where ranked.participant_rank <= 3) as participant_nicknames
      from ranked
     group by ranked.score_id
  )
  select totals.score_id,
         totals.participant_count,
         coalesce(profiles.participant_avatars, array[]::text[]) as participant_avatars,
         coalesce(profiles.participant_nicknames, array[]::text[]) as participant_nicknames,
         totals.last_practiced_at
    from totals
    left join profile_arrays profiles
      on profiles.score_id = totals.score_id
   order by totals.score_id;
end;
$$;

revoke all on function public.get_community_score_practice_summaries(uuid[])
  from public, anon, authenticated;
grant execute on function public.get_community_score_practice_summaries(uuid[])
  to anon, authenticated;

commit;
