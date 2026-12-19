begin;

-- ============================================================
-- 社区练习记录公开汇总：附带当天最多 5 个参与者头像 URL
-- 头像仅来自启用社区统计且当天练习过的账号；不返回账号 ID 或昵称。
-- ============================================================

drop function if exists public.get_community_practice_calendar();

create function public.get_community_practice_calendar()
returns table (
  practice_date date,
  participant_count integer,
  practice_count bigint,
  duration_seconds bigint,
  participant_avatars text[]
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
  ranked_avatars as (
    select
      activity.practice_date,
      profile.avatar_url,
      row_number() over (
        partition by activity.practice_date
        order by activity.user_practice_count desc, activity.user_id asc
      ) as avatar_rank
    from participant_activity activity
    left join public.community_profiles profile
      on profile.user_id = activity.user_id
  ),
  avatar_lists as (
    select
      ranked_avatars.practice_date,
      array_agg(ranked_avatars.avatar_url order by ranked_avatars.avatar_rank)
        filter (where ranked_avatars.avatar_rank <= 5) as participant_avatars
    from ranked_avatars
    group by ranked_avatars.practice_date
  )
  select
    totals.practice_date,
    totals.participant_count,
    totals.practice_count,
    totals.duration_seconds,
    coalesce(avatars.participant_avatars, array[]::text[]) as participant_avatars
  from daily_totals totals
  left join avatar_lists avatars
    on avatars.practice_date = totals.practice_date
  where totals.participant_count >= 1
  order by totals.practice_date;
$$;

revoke all on function public.get_community_practice_calendar() from public, anon, authenticated;
grant execute on function public.get_community_practice_calendar() to anon, authenticated;

commit;
