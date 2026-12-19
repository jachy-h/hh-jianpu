begin;

-- ============================================================
-- 社区练习记录公开汇总：附带当天最多 5 个参与者的头像与昵称
-- 昵称与头像按同一顺序返回，仅来自启用社区统计且当天练习过的账号；
-- 不返回账号 ID、设备、曲谱或练习明细。
-- ============================================================

drop function if exists public.get_community_practice_calendar();

create function public.get_community_practice_calendar()
returns table (
  practice_date date,
  participant_count integer,
  practice_count bigint,
  duration_seconds bigint,
  participant_avatars text[],
  participant_nicknames text[]
)
language sql
stable
security definer
set search_path = ''
as $$
  with recent as (
    select
      daily.practice_date,
      daily.user_id,
      daily.practice_count,
      daily.duration_seconds
    from public.community_practice_daily daily
    join public.community_practice_shares shares
      on shares.user_id = daily.user_id
     and shares.enabled = true
    where daily.practice_count > 0
      and daily.practice_date between (now() at time zone 'UTC')::date - 372
                                and (now() at time zone 'UTC')::date + 1
  ),
  daily_totals as (
    select
      recent.practice_date,
      count(distinct recent.user_id)::integer as participant_count,
      sum(recent.practice_count)::bigint as practice_count,
      sum(recent.duration_seconds)::bigint as duration_seconds
    from recent
    group by recent.practice_date
  ),
  participant_activity as (
    select
      recent.practice_date,
      recent.user_id,
      sum(recent.practice_count)::bigint as user_practice_count
    from recent
    group by recent.practice_date, recent.user_id
  ),
  ranked_participants as (
    select
      activity.practice_date,
      profile.avatar_url,
      profile.nickname,
      row_number() over (
        partition by activity.practice_date
        order by activity.user_practice_count desc, activity.user_id asc
      ) as participant_rank
    from participant_activity activity
    left join public.community_profiles profile
      on profile.user_id = activity.user_id
  ),
  participant_profiles as (
    select
      ranked_participants.practice_date,
      array_agg(ranked_participants.avatar_url order by ranked_participants.participant_rank)
        filter (where ranked_participants.participant_rank <= 5) as participant_avatars,
      array_agg(ranked_participants.nickname order by ranked_participants.participant_rank)
        filter (where ranked_participants.participant_rank <= 5) as participant_nicknames
    from ranked_participants
    group by ranked_participants.practice_date
  )
  select
    totals.practice_date,
    totals.participant_count,
    totals.practice_count,
    totals.duration_seconds,
    coalesce(profiles.participant_avatars, array[]::text[]) as participant_avatars,
    coalesce(profiles.participant_nicknames, array[]::text[]) as participant_nicknames
  from daily_totals totals
  left join participant_profiles profiles
    on profiles.practice_date = totals.practice_date
  where totals.participant_count >= 1
  order by totals.practice_date;
$$;

revoke all on function public.get_community_practice_calendar() from public, anon, authenticated;
grant execute on function public.get_community_practice_calendar() to anon, authenticated;

commit;
