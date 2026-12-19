begin;

-- ============================================================
-- 社区练习记录公开汇总：当天至少有 1 个参与账号练习即展示
-- ============================================================

create or replace function public.get_community_practice_calendar()
returns table (
  practice_date date,
  participant_count integer,
  practice_count bigint,
  duration_seconds bigint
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
  )
  select
    recent.practice_date,
    count(distinct recent.user_id)::integer,
    sum(recent.practice_count)::bigint,
    sum(recent.duration_seconds)::bigint
  from recent
  group by recent.practice_date
  having count(distinct recent.user_id) >= 1
  order by recent.practice_date;
$$;

revoke all on function public.get_community_practice_calendar() from public, anon, authenticated;
grant execute on function public.get_community_practice_calendar() to anon, authenticated;

commit;
