begin;

-- ============================================================
-- 站点访问洞察增加停留时长中位数
--
-- 在 get_public_site_usage_insights() 的 summary 中增加
-- medianDurationSeconds：近 7 日每次访问活跃时长（首末事件时间差）
-- 的中位数（percentile_cont(0.5)），保留 1 位小数；无访问为 null。
-- 仅为增量字段，不改动既有字段与历史数据。
-- ============================================================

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
      (select avg(extract(epoch from (last_at - started_at)))::double precision from visits) as avg_duration,
      (select percentile_cont(0.5) within group (
        order by extract(epoch from (last_at - started_at))::double precision
      ) from visits) as median_duration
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
      'medianDurationSeconds', case when (select visits from totals) > 0
        then round((select median_duration from totals)::numeric, 1)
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

revoke all on function public.get_public_site_usage_insights() from public, anon, authenticated;
grant execute on function public.get_public_site_usage_insights() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
