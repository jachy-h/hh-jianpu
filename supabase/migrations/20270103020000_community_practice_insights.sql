begin;

-- ============================================================
-- 社区练习账号洞察与供给指标（公开匿名聚合）
--
-- 只返回聚合结果，不返回账号、设备或曲谱标识；账号/创作者细分遵循 20 阈值。
-- 现有日历、周报、月报接口保持不变。
-- ============================================================

create or replace function public.get_public_community_practice_insights() returns jsonb
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select
      (now() at time zone 'UTC')::date as today,
      date_trunc('week', (now() at time zone 'UTC')::date::timestamp)::date as current_week
  ), week_series as (
    select (b.current_week - (n * 7))::date as week_start,
      (b.current_week - (n * 7) + 6)::date as week_end
    from bounds b cross join generate_series(0, 11) n
  ), practice as materialized (
    select
      daily.user_id,
      daily.practice_date,
      sum(daily.practice_count)::bigint as practice_count,
      sum(daily.duration_seconds)::bigint as duration_seconds
    from public.community_practice_daily daily
    join public.community_practice_shares shares
      on shares.user_id = daily.user_id and shares.enabled = true
    where daily.practice_count > 0
    group by daily.user_id, daily.practice_date
  ), first_practice as (
    select user_id, min(practice_date) as first_date from practice group by user_id
  ), weekly_activity as (
    select
      date_trunc('week', practice.practice_date::timestamp)::date as week_start,
      practice.user_id,
      count(distinct practice.practice_date)::int as practice_days,
      sum(practice.practice_count)::bigint as practice_count,
      sum(practice.duration_seconds)::bigint as duration_seconds
    from practice
    where practice.practice_date >= (select min(week_start) from week_series)
    group by 1, 2
  ), weekly_totals as (
    select
      ws.week_start,
      ws.week_end,
      count(distinct wa.user_id)::int as active_accounts,
      count(distinct wa.user_id) filter (
        where fp.first_date between ws.week_start and ws.week_end
      )::int as new_accounts,
      count(distinct wa.user_id) filter (
        where fp.first_date < ws.week_start
      )::int as returning_accounts,
      count(distinct p.practice_date)::int as practice_days,
      coalesce(sum(wa.practice_count), 0)::bigint as practice_count,
      coalesce(sum(wa.duration_seconds), 0)::bigint as duration_seconds
    from week_series ws
    left join weekly_activity wa on wa.week_start = ws.week_start
    left join first_practice fp on fp.user_id = wa.user_id
    left join practice p on p.user_id = wa.user_id and p.practice_date between ws.week_start and ws.week_end
    group by ws.week_start, ws.week_end
  ), weekly_rows as (
    select week_start, case
      when active_accounts between 1 and 19 then
        jsonb_build_object('key', week_start::text, 'weekEnd', week_end::text)
      else jsonb_build_object(
        'key', week_start::text,
        'weekEnd', week_end::text,
        'activeAccounts', active_accounts,
        'newAccounts', case when new_accounts between 1 and 19 then null else new_accounts end,
        'returningAccounts', case when returning_accounts between 1 and 19 then null else returning_accounts end,
        'practiceDays', practice_days,
        'practiceCount', practice_count,
        'durationSeconds', duration_seconds
      ) end as row
    from weekly_totals
  ), cohort_members as (
    select
      first_practice.user_id,
      date_trunc('week', first_practice.first_date::timestamp)::date as cohort_week
    from first_practice
    where first_practice.first_date >= (select min(week_start) from week_series)
  ), cohort_sizes as (
    select cohort_week, count(*)::int as total from cohort_members group by cohort_week
  ), cohort_offsets as (
    select k from generate_series(1, 8) k
  ), cohort_cells as (
    select
      cs.cohort_week,
      o.k as offset,
      case when cs.cohort_week + o.k * 7 + 6 > (select today from bounds) then null
        else (
          select count(distinct wa.user_id)::int
          from weekly_activity wa
          join cohort_members m on m.user_id = wa.user_id
          where m.cohort_week = cs.cohort_week
            and wa.week_start = cs.cohort_week + o.k * 7
        )
      end as active
    from cohort_sizes cs cross join cohort_offsets o
  ), cohort_rows as (
    select cs.cohort_week,
      case when cs.total < 20 then jsonb_build_object('key', cs.cohort_week::text)
        else jsonb_build_object(
          'key', cs.cohort_week::text,
          'total', cs.total,
          'cells', coalesce((
            select jsonb_agg(jsonb_build_object('offset', cc.offset, 'active', cc.active) order by cc.offset)
            from cohort_cells cc where cc.cohort_week = cs.cohort_week
          ), '[]'::jsonb)
        ) end as row
    from cohort_sizes cs
  ), activity_week as (
    select (b.current_week - 7)::date as week_start, (b.current_week - 1)::date as week_end from bounds b
  ), activity_days as (
    select p.user_id, count(distinct p.practice_date)::int as days
    from practice p cross join activity_week w
    where p.practice_date between w.week_start and w.week_end
    group by p.user_id
  ), activity_rows as (
    select jsonb_agg(jsonb_build_object('key', g::text, 'total', coalesce(c.total, 0)) order by g) as rows
    from generate_series(1, 7) g
    left join (select days, count(*)::bigint as total from activity_days group by days) c on c.days = g
  ), activity_json as (
    select case
      when (select count(*) from activity_days) = 0
        or product_analytics.safe_breakdown((select rows from activity_rows)) is null then null
      else jsonb_build_object(
        'weekStart', (select week_start::text from activity_week),
        'total', (select count(*) from activity_days),
        'buckets', (select rows from activity_rows)
      ) end as data
  ), recent_practice_days as (
    select distinct user_id, practice_date as day
    from practice
    cross join bounds b
    where practice.practice_date between b.today - 27 and b.today
  ), practice_runs as (
    select user_id,
      day - (row_number() over (partition by user_id order by day))::int as grp
    from recent_practice_days
  ), practice_streaks as (
    select user_id, max(cnt)::int as longest from (
      select user_id, grp, count(*) as cnt from practice_runs group by user_id, grp
    ) runs group by user_id
  ), streak_rows as (
    select jsonb_agg(jsonb_build_object('key', b.key, 'total', coalesce(c.total, 0)) order by b.lo) as rows
    from (values ('1', 1, 1), ('2to3', 2, 3), ('4to6', 4, 6), ('7to13', 7, 13), ('14plus', 14, 9999)) b(key, lo, hi)
    left join (
      select band.key, count(*)::bigint as total
      from practice_streaks s
      join (values ('1', 1, 1), ('2to3', 2, 3), ('4to6', 4, 6), ('7to13', 7, 13), ('14plus', 14, 9999)) band(key, lo, hi)
        on s.longest between band.lo and band.hi
      group by band.key
    ) c on c.key = b.key
  ), streak_json as (
    select case
      when (select count(*) from practice_streaks) = 0
        or product_analytics.safe_breakdown((select rows from streak_rows)) is null then null
      else jsonb_build_object(
        'total', (select count(*) from practice_streaks),
        'buckets', (select rows from streak_rows)
      ) end as data
  ), scores as materialized (
    select score.id, score.owner_id,
      (score.created_at at time zone 'UTC')::date as created_day,
      (score.updated_at at time zone 'UTC')::date as updated_day
    from public.community_scores score
    where score.hidden_at is null
  ), first_publish as (
    select owner_id, min(created_day) as first_day from scores group by owner_id
  ), supply_weekly as (
    select
      ws.week_start,
      ws.week_end,
      (select count(*)::int from scores s where s.created_day between ws.week_start and ws.week_end) as new_scores,
      (select count(distinct s.owner_id)::int from scores s
        where s.created_day between ws.week_start and ws.week_end
           or s.updated_day between ws.week_start and ws.week_end) as active_creators,
      (select count(*)::int from first_publish fp
        where fp.first_day between ws.week_start and ws.week_end) as new_creators,
      (select count(distinct e.score_id)::int
        from public.community_practice_events e
        join scores s on s.id = e.score_id
        join public.community_practice_shares shares
          on shares.user_id = e.user_id and shares.enabled = true
        where e.score_id is not null
          and e.practice_date between ws.week_start and ws.week_end) as practiced_scores,
      (select count(*)::int from scores s where s.created_day <= ws.week_end) as total_scores
    from week_series ws
  ), supply_rows as (
    select week_start, jsonb_build_object(
      'key', week_start::text,
      'weekEnd', week_end::text,
      'newScores', case when new_scores between 1 and 19 then null else new_scores end,
      'activeCreators', case when active_creators between 1 and 19 then null else active_creators end,
      'newCreators', case when new_creators between 1 and 19 then null else new_creators end,
      'practicedScores', case when practiced_scores between 1 and 19 then null else practiced_scores end,
      'totalScores', case when total_scores between 1 and 19 then null else total_scores end
    ) as row
    from supply_weekly
  ), creator_cohort_members as (
    select
      first_publish.owner_id,
      date_trunc('week', first_publish.first_day::timestamp)::date as cohort_week
    from first_publish
    where first_publish.first_day >= (select min(week_start) from week_series)
  ), creator_cohort_sizes as (
    select cohort_week, count(*)::int as total from creator_cohort_members group by cohort_week
  ), creator_cohort_cells as (
    select cc.cohort_week, o.k as offset,
      case when cc.cohort_week + o.k * 7 + 6 > (select today from bounds) then null
        else (
          select count(distinct s.owner_id)::int
          from scores s
          join creator_cohort_members m on m.owner_id = s.owner_id
          where m.cohort_week = cc.cohort_week
            and s.created_day between cc.cohort_week + o.k * 7 and cc.cohort_week + o.k * 7 + 6
        )
      end as active
    from creator_cohort_sizes cc cross join cohort_offsets o
  ), creator_cohort_rows as (
    select cc.cohort_week,
      case when cc.total < 20 then jsonb_build_object('key', cc.cohort_week::text)
        else jsonb_build_object(
          'key', cc.cohort_week::text,
          'total', cc.total,
          'cells', coalesce((
            select jsonb_agg(jsonb_build_object('offset', c.offset, 'active', c.active) order by c.offset)
            from creator_cohort_cells c where c.cohort_week = cc.cohort_week
          ), '[]'::jsonb)
        ) end as row
    from creator_cohort_sizes cc
  )
  select jsonb_build_object(
    'version', 1,
    'startDate', (select min(week_start)::text from week_series),
    'endDate', (select max(week_end)::text from week_series),
    'currentWeekStart', (select current_week::text from bounds),
    'weeks', coalesce((select jsonb_agg(row order by week_start) from weekly_rows), '[]'::jsonb),
    'cohorts', coalesce((select jsonb_agg(row order by cohort_week) from cohort_rows), '[]'::jsonb),
    'activity', jsonb_build_object(
      'sevenDays', (select data from activity_json),
      'streaks', (select data from streak_json)
    ),
    'supply', jsonb_build_object(
      'weeks', coalesce((select jsonb_agg(row order by week_start) from supply_rows), '[]'::jsonb),
      'creatorCohorts', coalesce((select jsonb_agg(row order by cohort_week) from creator_cohort_rows), '[]'::jsonb)
    )
  )
$$;

revoke all on function public.get_public_community_practice_insights() from public, anon, authenticated;
grant execute on function public.get_public_community_practice_insights() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
