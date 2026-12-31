begin;

-- ============================================================
-- 运营统计第一批：站点首访来源与版本维度
--
-- visit 事件可附带 first_source（首访来源）与 version（站点版本）。
-- 公开洞察增加 firstSources 与 versions 分组；原有 sources 保持每次访问口径。
-- ============================================================

alter table public.site_usage_events
  add column if not exists first_source text,
  add column if not exists version text;

create or replace function public.record_site_usage_events(p_browser_id uuid, p_events jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  receipt timestamptz := now();
  browser_key text := public.site_usage_browser_hash(p_browser_id);
  seen integer;
  event jsonb;
  v_kind text;
  v_visit uuid;
  v_occurred timestamptz;
  v_page text;
  v_device text;
  v_value double precision;
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  utm_pattern constant text := '^[a-z0-9][a-z0-9._~-]{0,63}$';
  version_pattern constant text := '^v?[0-9]+\.[0-9]+\.[0-9]+$';
  page_values constant text[] := array[
    'home', 'editor', 'score', 'help', 'changelog', 'labs', 'classroom', 'scores', 'other'
  ];
begin
  if p_browser_id is null or p_browser_id::text !~ uuid_pattern or jsonb_typeof(p_events) is distinct from 'array'
    or length(p_events::text) > 24000 then
    raise exception 'Invalid site usage batch' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) not between 1 and 30 then
    raise exception 'Invalid site usage batch size' using errcode = '22023';
  end if;

  select count(*) into seen from public.site_usage_events
    where id_hash = browser_key and received_at >= receipt - interval '24 hours';
  select seen + count(*) into seen from public.site_usage_vitals
    where id_hash = browser_key and received_at >= receipt - interval '24 hours';
  if seen >= 900 then
    return;
  end if;

  for event in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(event) <> 'object' then continue; end if;
    v_kind := event->>'kind';
    if coalesce(event->>'id', '') !~ uuid_pattern
      or coalesce(event->>'visit', '') !~ uuid_pattern
      or coalesce(event->>'at', '') !~ '^[0-9]{13}$' then
      continue;
    end if;
    v_visit := (event->>'visit')::uuid;
    v_occurred := to_timestamp((event->>'at')::double precision / 1000);
    if v_occurred < receipt - interval '48 hours' or v_occurred > receipt + interval '5 minutes' then
      continue;
    end if;
    v_page := coalesce(event->>'page', '');
    if not (v_page = any(page_values)) then continue; end if;

    if v_kind = 'vital' then
      if (event - array['id', 'at', 'visit', 'kind', 'page', 'device', 'metric', 'value']) <> '{}'::jsonb
        or coalesce(event->>'device', '') not in ('mobile', 'desktop', 'tablet')
        or coalesce(event->>'metric', '') not in ('LCP', 'INP', 'CLS', 'FCP', 'TTFB')
        or jsonb_typeof(event->'value') <> 'number' then
        continue;
      end if;
      v_device := event->>'device';
      v_value := (event->>'value')::double precision;
      if v_value < 0 or v_value >= 1000000000 then continue; end if;
      insert into public.site_usage_vitals (id_hash, id, visit_id, occurred_at, received_at, page, device, metric, value)
      values (browser_key, (event->>'id')::uuid, v_visit, v_occurred, receipt, v_page, v_device,
        event->>'metric', v_value)
      on conflict do nothing;
    elsif v_kind in ('visit', 'pageview', 'leave') then
      if v_kind = 'visit' then
        if (event - array[
          'id', 'at', 'visit', 'kind', 'page', 'source', 'browser', 'os', 'device', 'screen',
          'language', 'utm_source', 'utm_medium', 'utm_campaign', 'first_source', 'version'
        ]) <> '{}'::jsonb
          or coalesce(event->>'source', '') not in ('search', 'share', 'external', 'direct')
          or coalesce(event->>'browser', '') not in ('chrome', 'safari', 'firefox', 'edge', 'other')
          or coalesce(event->>'os', '') not in ('windows', 'macos', 'ios', 'android', 'linux', 'other')
          or coalesce(event->>'device', '') not in ('mobile', 'desktop', 'tablet')
          or coalesce(event->>'screen', '') not in ('lt360', '360to430', '431to768', '769to1024', 'gt1024')
          or coalesce(event->>'language', '') not in ('zh', 'en', 'other')
          or (event ? 'first_source' and coalesce(event->>'first_source', '') not in ('search', 'share', 'external', 'direct'))
          or (event ? 'version' and coalesce(event->>'version', '') !~ version_pattern)
          or (event ? 'utm_source' and coalesce(event->>'utm_source', '') !~ utm_pattern)
          or (event ? 'utm_medium' and coalesce(event->>'utm_medium', '') !~ utm_pattern)
          or (event ? 'utm_campaign' and coalesce(event->>'utm_campaign', '') !~ utm_pattern) then
          continue;
        end if;
        insert into public.site_usage_events (
          id_hash, id, visit_id, happened_at, received_at, kind, page, source, browser, os, device, screen,
          language, utm_source, utm_medium, utm_campaign, first_source, version
        )
        values (
          browser_key, (event->>'id')::uuid, v_visit, v_occurred, receipt, 'visit', v_page,
          event->>'source', event->>'browser', event->>'os', event->>'device', event->>'screen',
          event->>'language', event->>'utm_source', event->>'utm_medium', event->>'utm_campaign',
          event->>'first_source', event->>'version'
        )
        on conflict do nothing;
      else
        if (event - array['id', 'at', 'visit', 'kind', 'page']) <> '{}'::jsonb then
          continue;
        end if;
        insert into public.site_usage_events (id_hash, id, visit_id, happened_at, received_at, kind, page)
        values (browser_key, (event->>'id')::uuid, v_visit, v_occurred, receipt, v_kind, v_page)
        on conflict do nothing;
      end if;
    end if;
  end loop;
end;
$$;

revoke all on function public.record_site_usage_events(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_site_usage_events(uuid, jsonb) to anon, authenticated;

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
    select first_source as key, count(*)::int as total from visits where first_source is not null group by first_source
  ), version_group as (
    select version as key, count(*)::int as total from visits where version is not null group by version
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
