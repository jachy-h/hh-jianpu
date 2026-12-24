begin;

-- ============================================================
-- 看板样本缺口：在保持原有小样本隐藏行为的同时，返回「还差多少到 20 个样本」
--
-- 产品使用快照顶层新增 shortfalls；站点访问明细在 summary 下新增 shortfalls。
-- 只新增字段，不改变现有字段结构，旧客户端可继续忽略。
-- ============================================================

create or replace function product_analytics.breakdown_shortfall(rows jsonb) returns integer
language sql immutable set search_path = '' as $$
  select (20 - min((item->>'total')::bigint))::integer
  from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) item
  where (item->>'total')::bigint between 1 and 19
$$;

revoke all on function product_analytics.breakdown_shortfall(jsonb) from public, anon, authenticated;

-- 结算日按北京时间计算，先等待 48 小时补报，再为跨日任务留出 30 分钟。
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
      product_analytics.safe_breakdown(raw_rows) as rows,
      product_analytics.breakdown_shortfall(raw_rows) as shortfall
    from acquisition_rows
  ), task_device_rows as (
    select kind, jsonb_agg(to_jsonb(d) - 'kind' order by key) as raw_rows
    from task_devices d group by kind
  ), task_device_groups as (
    select kind,
      product_analytics.safe_breakdown(raw_rows) as rows,
      product_analytics.breakdown_shortfall(raw_rows) as shortfall
    from task_device_rows
  ), reason_rows as (
    select kind, jsonb_agg(to_jsonb(r) - 'kind' order by key) as raw_rows
    from reasons r group by kind
  ), reason_groups as (
    select kind,
      product_analytics.safe_breakdown(raw_rows) as rows,
      product_analytics.breakdown_shortfall(raw_rows) as shortfall
    from reason_rows
  ), duration_rows as (
    select cache, jsonb_agg(to_jsonb(d) - 'cache' order by key) as raw_rows
    from durations d group by cache
  ), duration_groups as (
    select cache,
      product_analytics.safe_breakdown(raw_rows) as rows,
      product_analytics.breakdown_shortfall(raw_rows) as shortfall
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
    'active', to_jsonb(active), 'activation', case when firsts.total between 1 and 19 then null else to_jsonb(firsts) end,
    'retention', case when retention.total between 1 and 19 then null else to_jsonb(retention) end,
    'retentionWeeks', coalesce((select jsonb_agg(
      case when w.total < 20 then jsonb_build_object('key', w.key) else to_jsonb(w) end order by w.key
    ) from retention_weeks w), '[]'::jsonb),
    'firstTasks', (select product_analytics.safe_breakdown(raw_rows) from first_task_rows),
    'acquisition', coalesce((select jsonb_object_agg(dimension, rows) from acquisition_groups), '{}'::jsonb),
    'tasks', coalesce((select jsonb_agg(
      case when t.total < 20 then jsonb_build_object('key', t.key) else to_jsonb(t) end order by t.key
    ) from task_totals t), '[]'::jsonb),
    'taskDevices', coalesce((select jsonb_object_agg(kind, rows) from task_device_groups), '{}'::jsonb),
    'reasons', coalesce((select jsonb_object_agg(kind, rows) from reason_groups), '{}'::jsonb),
    'durations', coalesce((select jsonb_object_agg(cache, rows) from duration_groups), '{}'::jsonb),
    'features', coalesce((select jsonb_agg(case when f.total < 20 then jsonb_build_object('key', f.key) else to_jsonb(f) end order by f.key) from features f), '[]'::jsonb),
    'shortfalls', jsonb_build_object(
      'activation', case when firsts.total between 1 and 19 then (20 - firsts.total)::integer else null end,
      'retention', case when retention.total between 1 and 19 then (20 - retention.total)::integer else null end,
      'acquisition', coalesce((
        select jsonb_object_agg(dimension, shortfall) from acquisition_groups where shortfall is not null
      ), '{}'::jsonb),
      'tasks', coalesce((
        select jsonb_object_agg(t.key, (20 - t.total)::integer) from task_totals t where t.total < 20
      ), '{}'::jsonb),
      'taskDevices', coalesce((
        select jsonb_object_agg(kind, shortfall) from task_device_groups where shortfall is not null
      ), '{}'::jsonb),
      'reasons', coalesce((
        select jsonb_object_agg(kind, shortfall) from reason_groups where shortfall is not null
      ), '{}'::jsonb),
      'durations', coalesce((
        select jsonb_object_agg(cache, shortfall) from duration_groups where shortfall is not null
      ), '{}'::jsonb),
      'features', coalesce((
        select jsonb_object_agg(f.key, (20 - f.total)::integer) from features f where f.total < 20
      ), '{}'::jsonb),
      'firstTasks', (select case when raw_rows is null then 20 else product_analytics.breakdown_shortfall(raw_rows) end from first_task_rows),
      'retentionWeeks', coalesce((
        select jsonb_object_agg(w.key::text, (20 - w.total)::integer) from retention_weeks w where w.total < 20
      ), '{}'::jsonb)
    ),
    'quality', to_jsonb(quality)
  )
  from active, firsts, retention, quality
$$;

create or replace function public.site_usage_breakdown_shortfall(rows jsonb) returns integer
language sql immutable set search_path = '' as $$
  select (20 - min((item->>'total')::bigint))::integer
  from jsonb_array_elements(coalesce(rows, '[]'::jsonb)) item
  where (item->>'total')::bigint between 1 and 19
$$;

revoke all on function public.site_usage_breakdown_shortfall(jsonb) from public, anon, authenticated;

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
      v.source, v.browser, v.os, v.device, v.screen, v.language,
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
      ('pages'), ('sources'), ('utmSources'), ('utmMediums'), ('utmCampaigns'),
      ('devices'), ('browsers'), ('os'), ('screens'), ('languages')
    ) fields(field)
    left join (
      select field,
        jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key) as rows
      from breakdown_rows group by field
    ) grouped on grouped.field = fields.field
  ), breakdown_results as (
    select field,
      public.site_usage_safe_breakdown(rows) as rows,
      public.site_usage_breakdown_shortfall(rows) as shortfall
    from breakdown_json
  ), vital_stats as (
    select v.metric, count(*)::int as samples,
      case when count(*) >= 20 then percentile_cont(0.75) within group (order by v.value) else null end as p75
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
      'bounceRate', case when (select visits from totals) >= 20
        then jsonb_build_object('visits', (select visits from totals), 'bounces', (select bounces from totals))
        else null end,
      'averageDurationSeconds', case when (select visits from totals) >= 20
        then round((select avg_duration from totals)::numeric, 1)
        else null end,
      'pages', (select rows from breakdown_results where field = 'pages'),
      'sources', (select rows from breakdown_results where field = 'sources'),
      'utmSources', (select rows from breakdown_results where field = 'utmSources'),
      'utmMediums', (select rows from breakdown_results where field = 'utmMediums'),
      'utmCampaigns', (select rows from breakdown_results where field = 'utmCampaigns'),
      'devices', (select rows from breakdown_results where field = 'devices'),
      'browsers', (select rows from breakdown_results where field = 'browsers'),
      'os', (select rows from breakdown_results where field = 'os'),
      'screens', (select rows from breakdown_results where field = 'screens'),
      'languages', (select rows from breakdown_results where field = 'languages'),
      'shortfalls', jsonb_build_object(
        'pages', (select shortfall from breakdown_results where field = 'pages'),
        'sources', (select shortfall from breakdown_results where field = 'sources'),
        'utmSources', (select shortfall from breakdown_results where field = 'utmSources'),
        'utmMediums', (select shortfall from breakdown_results where field = 'utmMediums'),
        'utmCampaigns', (select shortfall from breakdown_results where field = 'utmCampaigns'),
        'devices', (select shortfall from breakdown_results where field = 'devices'),
        'browsers', (select shortfall from breakdown_results where field = 'browsers'),
        'os', (select shortfall from breakdown_results where field = 'os'),
        'screens', (select shortfall from breakdown_results where field = 'screens'),
        'languages', (select shortfall from breakdown_results where field = 'languages')
      )
    ),
    'vitals', coalesce((
      select jsonb_object_agg(metric, jsonb_build_object('samples', samples, 'p75', p75))
      from vital_stats
    ), '{}'::jsonb)
  )
$$;

revoke all on function public.get_public_site_usage_insights() from public, anon, authenticated;
grant execute on function public.get_public_site_usage_insights() to anon, authenticated;

select product_analytics.refresh_reports();

notify pgrst, 'reload schema';
commit;
