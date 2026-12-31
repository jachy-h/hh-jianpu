begin;

-- ============================================================
-- 开发者看板移除 20 样本阈值：所有公开聚合返回实际值
-- 保留函数签名与返回字段形状；shortfalls 仍返回空对象以兼容旧客户端。
-- ============================================================

create or replace function product_analytics.build_report(p_end date) returns jsonb
language sql stable set search_path = '' as $$
  with period as (
    select
      (p_end - 6)::timestamp at time zone 'Asia/Shanghai' as started,
      (p_end + 1)::timestamp at time zone 'Asia/Shanghai' as finished,
      (p_end - 13)::timestamp at time zone 'Asia/Shanghai' as previous
  ), observed as (
    select id, (first_at at time zone 'Asia/Shanghai')::date as first_day,
      (first_use at time zone 'Asia/Shanghai')::date as use_day, first_feature, first_use
    from product_analytics.browsers
  ), recent as materialized (
    select e.* from product_analytics.events e cross join period p
    where e.happened_at >= p.previous and e.happened_at < p.finished + interval '30 minutes'
  ), uses as materialized (
    select e.browser, e.kind, e.visit, e.happened_at from recent e
    where product_analytics.is_use(e.kind, e.phase, e.format)
  ), active as (
    select count(distinct u.browser) filter (where u.happened_at >= p.started and u.happened_at < p.finished) as current,
      count(distinct u.browser) filter (where u.happened_at < p.started) as previous,
      count(distinct u.browser) filter (where u.happened_at >= p.started and u.happened_at < p.finished and b.first_use < p.started) as returning
    from uses u join observed b on b.id = u.browser cross join period p
  ), firsts as (
    select count(*) as total, count(*) filter (where use_day between first_day and first_day + 6) as completed
    from observed where first_day between p_end - 12 and p_end - 6
  ), activation_split as (
    select first_feature as key, count(*) as total
    from observed where first_day between p_end - 12 and p_end - 6 and use_day between first_day and first_day + 6
    group by first_feature
  ), retention_browsers as (
    select b.use_day, exists (
      select 1 from product_analytics.events e
      where e.browser = b.id and e.happened_at >= (b.use_day + 7)::timestamp at time zone 'Asia/Shanghai'
        and e.happened_at < (b.use_day + 14)::timestamp at time zone 'Asia/Shanghai'
        and product_analytics.is_use(e.kind, e.phase, e.format)
    ) as returned
    from observed b where b.use_day between p_end - 68 and p_end - 13
  ), retention as (
    select count(*) as total, count(*) filter (where returned) as completed
    from retention_browsers where use_day between p_end - 19 and p_end - 13
  ), retention_weeks as (
    select date_trunc('week', use_day::timestamp)::date as key, count(*) as total, count(*) filter (where returned) as completed
    from retention_browsers
    where use_day >= date_trunc('week', (p_end - 68)::timestamp)::date + 7
      and date_trunc('week', use_day::timestamp)::date + 19 <= p_end
    group by 1
  ), visits as (
    select v.entry, v.source, v.device,
      (v.entry in ('editor', 'score') or exists (
        select 1 from recent t where t.browser = v.browser and t.visit = v.visit and t.kind = 'tool'
      )) as entered,
      exists (select 1 from uses u where u.browser = v.browser and u.visit = v.visit) as used
    from recent v cross join period p
    where v.kind = 'visit' and v.happened_at >= p.started and v.happened_at < p.finished
  ), acquisitions as (
    select d.dimension, d.key, count(*) as total, count(*) filter (where entered) as entered,
      count(*) filter (where entered and used) as completed
    from visits v cross join lateral (values ('source', v.source), ('entry', v.entry), ('device', v.device)) d(dimension, key)
    group by 1, 2
  ), tasks as (
    select a.kind, a.format, v.device, terminal.phase, terminal.reason, terminal.cache, terminal.duration,
      exists (
        select 1 from recent r where r.browser = a.browser and r.visit = a.visit and r.kind = 'recognition' and r.attempt = a.attempt
          and r.phase = 'applied' and r.happened_at between terminal.happened_at and a.happened_at + interval '30 minutes'
      ) as applied
    from recent a cross join period p
    left join recent v on v.browser = a.browser and v.visit = a.visit and v.kind = 'visit'
    left join lateral (
      select t.phase, t.reason, t.cache, t.duration, t.happened_at from recent t
      where t.browser = a.browser and t.visit = a.visit and t.kind = a.kind and t.attempt = a.attempt
        and t.phase in ('success', 'failure', 'cancel')
        and t.happened_at between a.happened_at and a.happened_at + interval '30 minutes'
      order by t.happened_at, t.id limit 1
    ) terminal on true
    where a.phase = 'start' and a.happened_at >= p.started and a.happened_at < p.finished
  ), task_totals as (
    select kind as key, count(*) as total, count(*) filter (where phase = 'success') as completed,
      count(*) filter (where phase = 'failure') as failed, count(*) filter (where phase = 'cancel') as cancelled,
      count(*) filter (where phase is null) as missing, count(*) filter (where applied) as applied,
      count(*) filter (where kind = 'export' and format = 'print' and phase = 'success') as print_opened
    from tasks group by kind
  ), task_devices as (
    select kind, coalesce(device, 'unknown') as key, count(*) as total, count(*) filter (where phase = 'success') as completed
    from tasks group by 1, 2
  ), reasons as (
    select kind, coalesce(reason, 'unknown') as key, count(*) as total
    from tasks where phase = 'failure' group by 1, 2
  ), durations as (
    select coalesce(cache, 'unknown') as cache, duration as key, count(*) as total
    from tasks where kind = 'recognition' and phase = 'success' and duration is not null group by 1, 2
  ), features as (
    select kind as key, count(distinct browser) as total from uses u cross join period p
    where u.happened_at >= p.started and u.happened_at < p.finished group by kind
  ), quality as (
    select coalesce(sum(duplicates), 0) as duplicates, coalesce(sum(rejected), 0) as rejected, coalesce(sum(delayed), 0) as delayed
    from product_analytics.quality where day between p_end - 6 and p_end
  ), acquisition_rows as (
    select dimension, jsonb_agg(to_jsonb(a) - 'dimension' order by key) as raw_rows
    from acquisitions a group by dimension
  ), acquisition_groups as (
    select dimension,
      raw_rows as rows,
      null::integer as shortfall
    from acquisition_rows
  ), task_device_rows as (
    select kind, jsonb_agg(to_jsonb(d) - 'kind' order by key) as raw_rows
    from task_devices d group by kind
  ), task_device_groups as (
    select kind,
      raw_rows as rows,
      null::integer as shortfall
    from task_device_rows
  ), reason_rows as (
    select kind, jsonb_agg(to_jsonb(r) - 'kind' order by key) as raw_rows
    from reasons r group by kind
  ), reason_groups as (
    select kind,
      raw_rows as rows,
      null::integer as shortfall
    from reason_rows
  ), duration_rows as (
    select cache, jsonb_agg(to_jsonb(d) - 'cache' order by key) as raw_rows
    from durations d group by cache
  ), duration_groups as (
    select cache,
      raw_rows as rows,
      null::integer as shortfall
    from duration_rows
  ), first_task_rows as (
    select jsonb_agg(to_jsonb(a) order by key) as raw_rows from activation_split a
  )
  select jsonb_build_object(
    'version', 1, 'startDate', (select min(first_day) from observed), 'endDate', p_end,
    'hasFullWindow', coalesce((select min(first_day) <= p_end - 6 from observed), false),
    'hasPriorWindow', coalesce((select min(first_day) <= p_end - 13 from observed), false),
    'hasActivationWindow', coalesce((select min(first_day) <= p_end - 6 from observed), false),
    'hasRetentionWindow', coalesce((select min(use_day) <= p_end - 13 from observed), false),
    'active', to_jsonb(active), 'activation', to_jsonb(firsts),
    'retention', to_jsonb(retention),
    'retentionWeeks', coalesce((select jsonb_agg(
      to_jsonb(w) order by w.key
    ) from retention_weeks w), '[]'::jsonb),
    'firstTasks', (select raw_rows from first_task_rows),
    'acquisition', coalesce((select jsonb_object_agg(dimension, rows) from acquisition_groups), '{}'::jsonb),
    'tasks', coalesce((select jsonb_agg(
      to_jsonb(t) order by t.key
    ) from task_totals t), '[]'::jsonb),
    'taskDevices', coalesce((select jsonb_object_agg(kind, rows) from task_device_groups), '{}'::jsonb),
    'reasons', coalesce((select jsonb_object_agg(kind, rows) from reason_groups), '{}'::jsonb),
    'durations', coalesce((select jsonb_object_agg(cache, rows) from duration_groups), '{}'::jsonb),
    'features', coalesce((select jsonb_agg(to_jsonb(f) order by f.key) from features f), '[]'::jsonb),
    'shortfalls', '{}'::jsonb,
    'quality', to_jsonb(quality)
  )
  from active, firsts, retention, quality
$$;


create or replace function product_analytics.ops_insights(p_end date) returns jsonb
language sql stable set search_path = '' as $$
  with bounds as (
    select
      (p_end - 6)::timestamp at time zone 'Asia/Shanghai' as started,
      (p_end + 1)::timestamp at time zone 'Asia/Shanghai' as finished,
      (p_end - 13)::timestamp at time zone 'Asia/Shanghai' as prev_started,
      (p_end - 27)::timestamp at time zone 'Asia/Shanghai' as month_started
  ), recent as materialized (
    select e.* from product_analytics.events e cross join bounds b
    where e.happened_at >= b.month_started and e.happened_at < b.finished
  ), uses as materialized (
    select e.browser, e.visit, (e.happened_at at time zone 'Asia/Shanghai')::date as day, e.happened_at
    from recent e
    where product_analytics.is_use(e.kind, e.phase, e.format)
  ), cur as (
    select distinct u.browser from uses u cross join bounds b
    where u.happened_at >= b.started and u.happened_at < b.finished
  ), prev as (
    select distinct u.browser from uses u cross join bounds b
    where u.happened_at >= b.prev_started and u.happened_at < b.started
  ), growth_counts as (
    select
      (select count(*) from cur)::bigint as current_total,
      (select count(*) from prev)::bigint as previous_total,
      (select count(*) from cur join product_analytics.browsers b on b.id = cur.browser cross join bounds bs
        where b.first_use >= bs.started and b.first_use < bs.finished)::bigint as new_count,
      (select count(*) from cur join prev p on p.browser = cur.browser)::bigint as retained_count,
      (select count(*) from cur join product_analytics.browsers b on b.id = cur.browser cross join bounds bs
        where b.first_use < bs.started
          and not exists (select 1 from prev p where p.browser = cur.browser))::bigint as resurrected_count,
      (select count(*) from prev
        where not exists (select 1 from cur c where c.browser = prev.browser))::bigint as churned_count
  ), growth_json as (
    select jsonb_build_object(
      'current', current_total,
      'previous', previous_total,
      'new', new_count,
      'retained', retained_count,
      'resurrected', resurrected_count,
      'churned', churned_count,
      'quickRatio', case when churned_count = 0 then null
        else round(((new_count + resurrected_count)::numeric / churned_count), 2) end
    ) as data
    from growth_counts
  ), days7 as (
    select u.browser, count(distinct u.day)::int as days
    from uses u cross join bounds b
    where u.happened_at >= b.started and u.happened_at < b.finished
    group by u.browser
  ), days28 as (
    select u.browser, count(distinct u.day)::int as days
    from uses u cross join bounds b
    where u.happened_at >= b.month_started and u.happened_at < b.finished
    group by u.browser
  ), distribution7 as (
    select jsonb_agg(jsonb_build_object('key', g::text, 'total', coalesce(c.total, 0)) order by g) as rows
    from generate_series(1, 7) g
    left join (select days, count(*)::bigint as total from days7 group by days) c on c.days = g
  ), distribution28 as (
    select jsonb_agg(jsonb_build_object('key', b.key, 'total', coalesce(c.total, 0)) order by b.lo) as rows
    from (values ('1to3', 1, 3), ('4to7', 4, 7), ('8to14', 8, 14), ('15to21', 15, 21), ('22to28', 22, 28)) b(key, lo, hi)
    left join (
      select band.key, count(*)::bigint as total
      from days28 d
      join (values ('1to3', 1, 3), ('4to7', 4, 7), ('8to14', 8, 14), ('15to21', 15, 21), ('22to28', 22, 28)) band(key, lo, hi)
        on d.days between band.lo and band.hi
      group by band.key
    ) c on c.key = b.key
  ), activity_json as (
    select jsonb_build_object(
      'sevenDays', jsonb_build_object(
        'total', (select count(*) from days7), 'buckets', (select rows from distribution7)),
      'twentyEightDays', jsonb_build_object(
        'total', (select count(*) from days28), 'buckets', (select rows from distribution28))
    ) as data
  ), cohort_members as (
    select b.id as browser,
      date_trunc('week', (b.first_use at time zone 'Asia/Shanghai')::date::timestamp)::date as cohort_week
    from product_analytics.browsers b
    where b.first_use is not null
      and date_trunc('week', (b.first_use at time zone 'Asia/Shanghai')::date::timestamp)::date
          between date_trunc('week', (p_end - 84)::timestamp)::date
              and date_trunc('week', p_end::timestamp)::date
  ), cohort_sizes as (
    select cohort_week, count(*)::int as total from cohort_members group by cohort_week
  ), cohort_offsets as (
    select k from generate_series(1, 8) k
  ), cohort_cells as (
    select cs.cohort_week, o.k as offset,
      case when cs.cohort_week + o.k * 7 + 6 > p_end then null
        else (
          select count(*)::int
          from cohort_members m
          join product_analytics.events e on e.browser = m.browser
          where m.cohort_week = cs.cohort_week
            and e.happened_at >= ((cs.cohort_week + o.k * 7)::timestamp at time zone 'Asia/Shanghai')
            and e.happened_at < ((cs.cohort_week + o.k * 7 + 7)::timestamp at time zone 'Asia/Shanghai')
            and product_analytics.is_use(e.kind, e.phase, e.format)
        )
      end as active
    from cohort_sizes cs cross join cohort_offsets o
  ), cohort_rows as (
    select cs.cohort_week,
      jsonb_build_object(
        'key', cs.cohort_week::text,
        'total', cs.total,
        'cells', coalesce((
          select jsonb_agg(jsonb_build_object('offset', cc.offset, 'active', cc.active) order by cc.offset)
          from cohort_cells cc where cc.cohort_week = cs.cohort_week
        ), '[]'::jsonb)
      ) as row
    from cohort_sizes cs
  ), first_value as (
    select b.id,
      case when b.first_use is null then 'none'
        when b.first_use - b.first_at < interval '1 hour' then 'lt1h'
        when b.first_use - b.first_at < interval '24 hours' then '1to24h'
        when b.first_use - b.first_at < interval '7 days' then '1to7d'
        else 'gte7d' end as bucket
    from product_analytics.browsers b
    where (b.first_at at time zone 'Asia/Shanghai')::date between p_end - 12 and p_end - 6
  ), first_value_counts as (
    select bucket, count(*)::bigint as total from first_value group by bucket
  ), first_value_rows as (
    select jsonb_agg(jsonb_build_object('key', v.key, 'total', coalesce(c.total, 0)) order by v.ord) as rows
    from (values ('lt1h', 1), ('1to24h', 2), ('1to7d', 3), ('gte7d', 4), ('none', 5)) v(key, ord)
    left join first_value_counts c on c.bucket = v.key
  ), visits as (
    select v.first_source, v.version,
      (v.entry in ('editor', 'score') or exists (
        select 1 from recent t where t.browser = v.browser and t.visit = v.visit and t.kind = 'tool'
      )) as entered,
      exists (select 1 from uses u where u.browser = v.browser and u.visit = v.visit) as used
    from recent v cross join bounds b
    where v.kind = 'visit' and v.happened_at >= b.started and v.happened_at < b.finished
  ), first_source_rows as (
    select jsonb_agg(to_jsonb(x) order by x.key) as rows from (
      select coalesce(first_source, 'unknown') as key, count(*) as total,
        count(*) filter (where entered) as entered,
        count(*) filter (where entered and used) as completed
      from visits group by 1
    ) x
  ), version_rows as (
    select jsonb_agg(to_jsonb(x) order by x.key) as rows from (
      select coalesce(version, 'unknown') as key, count(*) as total,
        count(*) filter (where entered) as entered,
        count(*) filter (where entered and used) as completed
      from visits group by 1
    ) x
  ), feature_rows as (
    select e.feature as key, count(distinct e.browser)::int as total
    from recent e cross join bounds b
    where e.kind = 'feature' and e.phase = 'seen' and e.feature is not null
      and e.happened_at >= b.started and e.happened_at < b.finished
      and exists (
        select 1 from uses u
        where u.browser = e.browser
          and u.happened_at >= b.started and u.happened_at < b.finished
      )
    group by e.feature
  ), practice_events as materialized (
    select e.browser, (e.happened_at at time zone 'Asia/Shanghai')::date as day, e.minutes
    from recent e cross join bounds b
    where e.kind = 'practice' and e.phase = 'seen' and e.minutes is not null
      and e.happened_at >= b.month_started and e.happened_at < b.finished
  ), practice_active as (
    select count(distinct browser)::int as total from practice_events where day between p_end - 6 and p_end
  ), practice_days7 as (
    select browser, count(distinct day)::int as days from practice_events
    where day between p_end - 6 and p_end group by browser
  ), practice_days28 as (
    select browser, count(distinct day)::int as days from practice_events
    where day between p_end - 27 and p_end group by browser
  ), practice_runs as (
    select browser,
      day - (row_number() over (partition by browser order by day))::int as grp
    from (select distinct browser, day from practice_events where day between p_end - 27 and p_end) pd
  ), practice_streaks as (
    select browser, max(cnt)::int as longest from (
      select browser, grp, count(*) as cnt from practice_runs group by browser, grp
    ) runs group by browser
  ), practice_dist7 as (
    select jsonb_agg(jsonb_build_object('key', g::text, 'total', coalesce(c.total, 0)) order by g) as rows
    from generate_series(1, 7) g
    left join (select days, count(*)::bigint as total from practice_days7 group by days) c on c.days = g
  ), practice_dist28 as (
    select jsonb_agg(jsonb_build_object('key', b.key, 'total', coalesce(c.total, 0)) order by b.lo) as rows
    from (values ('1to3', 1, 3), ('4to7', 4, 7), ('8to14', 8, 14), ('15to21', 15, 21), ('22to28', 22, 28)) b(key, lo, hi)
    left join (
      select band.key, count(*)::bigint as total
      from practice_days28 d
      join (values ('1to3', 1, 3), ('4to7', 4, 7), ('8to14', 8, 14), ('15to21', 15, 21), ('22to28', 22, 28)) band(key, lo, hi)
        on d.days between band.lo and band.hi
      group by band.key
    ) c on c.key = b.key
  ), practice_streak_rows as (
    select jsonb_agg(jsonb_build_object('key', b.key, 'total', coalesce(c.total, 0)) order by b.lo) as rows
    from (values ('1', 1, 1), ('2to3', 2, 3), ('4to6', 4, 6), ('7to13', 7, 13), ('14plus', 14, 9999)) b(key, lo, hi)
    left join (
      select band.key, count(*)::bigint as total
      from practice_streaks s
      join (values ('1', 1, 1), ('2to3', 2, 3), ('4to6', 4, 6), ('7to13', 7, 13), ('14plus', 14, 9999)) band(key, lo, hi)
        on s.longest between band.lo and band.hi
      group by band.key
    ) c on c.key = b.key
  ), practice_minutes as (
    select jsonb_agg(jsonb_build_object('key', v.key, 'total', coalesce(c.total, 0)) order by v.ord) as rows
    from (values ('lt5', 1), ('5to15', 2), ('15to30', 3), ('30to60', 4), ('gte60', 5)) v(key, ord)
    left join (
      select minutes as key, count(*)::bigint as total from practice_events
      where day between p_end - 6 and p_end group by minutes
    ) c on c.key = v.key
  ), practice_json as (
    select jsonb_build_object(
      'active', (select total from practice_active),
      'sevenDays', jsonb_build_object(
        'total', (select count(*) from practice_days7),
        'buckets', (select rows from practice_dist7)
      ),
      'twentyEightDays', jsonb_build_object(
        'total', (select count(*) from practice_days28),
        'buckets', (select rows from practice_dist28)
      ),
      'streaks', jsonb_build_object(
        'total', (select count(*) from practice_streaks),
        'buckets', (select rows from practice_streak_rows)
      ),
      'minutes', jsonb_build_object(
        'total', (select count(*) from practice_events where day between p_end - 6 and p_end),
        'buckets', (select rows from practice_minutes)
      )
    ) as data
  )
  select jsonb_build_object(
    'growth', (select data from growth_json),
    'activity', (select data from activity_json),
    'cohorts', coalesce((select jsonb_agg(row order by cohort_week) from cohort_rows), '[]'::jsonb),
    'firstValue', jsonb_build_object(
      'total', (select count(*) from first_value),
      'buckets', (select rows from first_value_rows)
    ),
    'firstSources', coalesce((select rows from first_source_rows), '[]'::jsonb),
    'versions', coalesce((select rows from version_rows), '[]'::jsonb),
    'featureUsage', coalesce((
      select jsonb_agg(to_jsonb(f) order by f.key)
      from feature_rows f
    ), '[]'::jsonb),
    'practice', (select data from practice_json)
  )
$$;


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
    select week_start, jsonb_build_object(
      'key', week_start::text,
      'weekEnd', week_end::text,
      'activeAccounts', active_accounts,
      'newAccounts', new_accounts,
      'returningAccounts', returning_accounts,
      'practiceDays', practice_days,
      'practiceCount', practice_count,
      'durationSeconds', duration_seconds
    ) as row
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
      jsonb_build_object(
        'key', cs.cohort_week::text,
        'total', cs.total,
        'cells', coalesce((
          select jsonb_agg(jsonb_build_object('offset', cc.offset, 'active', cc.active) order by cc.offset)
          from cohort_cells cc where cc.cohort_week = cs.cohort_week
        ), '[]'::jsonb)
      ) as row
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
    select jsonb_build_object(
      'weekStart', (select week_start::text from activity_week),
      'total', (select count(*) from activity_days),
      'buckets', (select rows from activity_rows)
    ) as data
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
    select jsonb_build_object(
      'total', (select count(*) from practice_streaks),
      'buckets', (select rows from streak_rows)
    ) as data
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
      'newScores', new_scores,
      'activeCreators', active_creators,
      'newCreators', new_creators,
      'practicedScores', practiced_scores,
      'totalScores', total_scores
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
      jsonb_build_object(
        'key', cc.cohort_week::text,
        'total', cc.total,
        'cells', coalesce((
          select jsonb_agg(jsonb_build_object('offset', c.offset, 'active', c.active) order by c.offset)
          from creator_cohort_cells c where c.cohort_week = cc.cohort_week
        ), '[]'::jsonb)
      ) as row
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


create or replace function public.get_public_site_usage_insights() returns jsonb
language sql stable security definer set search_path = '' as $$
  with bounds as (
    select
      (now() at time zone 'Asia/Shanghai')::date - 6 as start_day,
      (now() at time zone 'Asia/Shanghai')::date as end_day,
      (((now() at time zone 'Asia/Shanghai')::date - 6)::timestamp at time zone 'Asia/Shanghai') as started,
      (((now() at time zone 'Asia/Shanghai')::date + 1)::timestamp at time zone 'Asia/Shanghai') as finished
  ), recent as materialized (
    select e.* from public.site_usage_events e cross join bounds b
    where e.happened_at >= b.started and e.happened_at < b.finished
  ), visits as materialized (
    select v.id_hash, v.visit_id, v.happened_at as started_at,
      greatest(v.happened_at, coalesce((
        select max(e.happened_at) from recent e
        where e.id_hash = v.id_hash and e.visit_id = v.visit_id
      ), v.happened_at)) as last_at,
      (select count(*) from recent e
        where e.id_hash = v.id_hash and e.visit_id = v.visit_id and e.kind = 'pageview') as pageviews,
      v.page as entry_page,
      coalesce((
        select e.page from recent e
        where e.id_hash = v.id_hash and e.visit_id = v.visit_id and e.kind in ('pageview', 'leave')
        order by e.happened_at desc, e.id desc limit 1
      ), v.page) as exit_page,
      v.source, v.first_source, v.version, v.browser, v.os, v.device, v.screen, v.language,
      v.utm_source, v.utm_medium, v.utm_campaign
    from recent v
    where v.kind = 'visit'
  ), pageviews as (
    select page from recent where kind = 'pageview'
  ), totals as (
    select
      (select count(*)::int from pageviews) as pageviews,
      (select count(*)::int from visits) as visits,
      (select count(distinct id_hash)::int from visits) as visitors,
      (select count(*)::int from visits where pageviews = 1) as bounces,
      (select avg(extract(epoch from (last_at - started_at)))::double precision from visits) as avg_duration
  ), day_series as (
    select generate_series(start_day::timestamp, end_day::timestamp, interval '1 day')::date as day
      from bounds
  ), day_pageviews as (
    select (happened_at at time zone 'Asia/Shanghai')::date as day, count(*)::int as total
    from recent where kind = 'pageview'
    group by 1
  ), day_visits as (
    select (started_at at time zone 'Asia/Shanghai')::date as day, count(*)::int as total,
      count(distinct id_hash)::int as visitors
    from visits group by 1
  ), pages_group as (
    select page as key, count(*)::int as total from pageviews group by page
  ), source_group as (
    select source as key, count(*)::int as total from visits group by source
  ), first_source_group as (
    select coalesce(first_source, 'unknown') as key, count(*)::int as total from visits group by 1
  ), version_group as (
    select coalesce(version, 'unknown') as key, count(*)::int as total from visits group by 1
  ), utm_source_group as (
    select utm_source as key, count(*)::int as total from visits where utm_source is not null group by utm_source
  ), utm_medium_group as (
    select utm_medium as key, count(*)::int as total from visits where utm_medium is not null group by utm_medium
  ), utm_campaign_group as (
    select utm_campaign as key, count(*)::int as total from visits where utm_campaign is not null group by utm_campaign
  ), device_group as (
    select device as key, count(*)::int as total from visits group by device
  ), browser_group as (
    select browser as key, count(*)::int as total from visits group by browser
  ), os_group as (
    select os as key, count(*)::int as total from visits group by os
  ), screen_group as (
    select screen as key, count(*)::int as total from visits group by screen
  ), language_group as (
    select language as key, count(*)::int as total from visits group by language
  ), breakdown_rows as (
    select 'pages' as field, key, total from pages_group
    union all select 'sources', key, total from source_group
    union all select 'firstSources', key, total from first_source_group
    union all select 'versions', key, total from version_group
    union all select 'utmSources', key, total from utm_source_group
    union all select 'utmMediums', key, total from utm_medium_group
    union all select 'utmCampaigns', key, total from utm_campaign_group
    union all select 'devices', key, total from device_group
    union all select 'browsers', key, total from browser_group
    union all select 'os', key, total from os_group
    union all select 'screens', key, total from screen_group
    union all select 'languages', key, total from language_group
  ), breakdown_json as (
    select fields.field, coalesce(grouped.rows, '[]'::jsonb) as rows
    from (values
      ('pages'), ('sources'), ('firstSources'), ('versions'),
      ('utmSources'), ('utmMediums'), ('utmCampaigns'),
      ('devices'), ('browsers'), ('os'), ('screens'), ('languages')
    ) fields(field)
    left join (
      select field,
        jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key) as rows
      from breakdown_rows group by field
    ) grouped on grouped.field = fields.field
  ), vital_stats as (
    select v.metric, count(*)::int as samples,
      percentile_cont(0.75) within group (order by v.value) as p75
    from public.site_usage_vitals v cross join bounds b
    where v.occurred_at >= b.started and v.occurred_at < b.finished
    group by v.metric
  )
  select jsonb_build_object(
    'version', 1,
    'startDate', (select start_day::text from bounds),
    'endDate', (select end_day::text from bounds),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object(
        'date', d.day::text,
        'pageviews', coalesce(p.total, 0),
        'visits', coalesce(v.total, 0),
        'visitors', coalesce(v.visitors, 0)
      ) order by d.day)
      from day_series d
      left join day_pageviews p on p.day = d.day
      left join day_visits v on v.day = d.day
    ), '[]'::jsonb),
    'summary', jsonb_build_object(
      'pageviews', (select pageviews from totals),
      'visits', (select visits from totals),
      'visitors', (select visitors from totals),
      'bounceRate', case when (select visits from totals) > 0
        then jsonb_build_object('visits', (select visits from totals), 'bounces', (select bounces from totals))
        else null end,
      'averageDurationSeconds', case when (select visits from totals) > 0
        then round((select avg_duration from totals)::numeric, 1)
        else null end,
      'pages', (select rows from breakdown_json where field = 'pages'),
      'sources', (select rows from breakdown_json where field = 'sources'),
      'firstSources', (select rows from breakdown_json where field = 'firstSources'),
      'versions', (select rows from breakdown_json where field = 'versions'),
      'utmSources', (select rows from breakdown_json where field = 'utmSources'),
      'utmMediums', (select rows from breakdown_json where field = 'utmMediums'),
      'utmCampaigns', (select rows from breakdown_json where field = 'utmCampaigns'),
      'devices', (select rows from breakdown_json where field = 'devices'),
      'browsers', (select rows from breakdown_json where field = 'browsers'),
      'os', (select rows from breakdown_json where field = 'os'),
      'screens', (select rows from breakdown_json where field = 'screens'),
      'languages', (select rows from breakdown_json where field = 'languages'),
      'shortfalls', '{}'::jsonb
    ),
    'vitals', coalesce((
      select jsonb_object_agg(metric, jsonb_build_object('samples', samples, 'p75', p75))
      from vital_stats
    ), '{}'::jsonb)
  )
$$;



revoke all on function product_analytics.build_report(date) from public, anon, authenticated;
revoke all on function product_analytics.ops_insights(date) from public, anon, authenticated;
revoke all on function public.get_public_community_practice_insights() from public, anon, authenticated;
grant execute on function public.get_public_community_practice_insights() to anon, authenticated;
revoke all on function public.get_public_site_usage_insights() from public, anon, authenticated;
grant execute on function public.get_public_site_usage_insights() to anon, authenticated;

-- 重建 90 天内已有结算快照，避免历史趋势仍保留旧阈值隐藏结果。
do $$
declare
  report_day date;
  cutoff date := ((now() - interval '90 days') at time zone 'Asia/Shanghai')::date;
begin
  for report_day in
    select end_day from product_analytics.reports where end_day >= cutoff order by end_day
  loop
    update product_analytics.reports
      set payload = product_analytics.build_report(report_day) || product_analytics.ops_insights(report_day),
          generated_at = now()
      where end_day = report_day;
  end loop;
end;
$$;

select product_analytics.refresh_reports();

notify pgrst, 'reload schema';
commit;
