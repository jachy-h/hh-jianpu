begin;

-- ============================================================
-- 统计增加 IP 归属地（国家/省/市）
--
-- 只保存 IP 归属地派生字段，不保存原始 IP：
-- 1. site_usage_events / product_analytics.events 增加 country_code、region、city；
-- 2. visit 事件允许携带地理字段并校验，其余事件继续严格白名单；
-- 3. 站点洞察与产品报表增加按访问次数的地域分组（旧记录归 unknown）。
-- ============================================================

alter table public.site_usage_events
  add column if not exists country_code text,
  add column if not exists region text,
  add column if not exists city text;

alter table public.site_usage_events
  drop constraint if exists site_usage_events_country_code_check,
  drop constraint if exists site_usage_events_region_check,
  drop constraint if exists site_usage_events_city_check;
alter table public.site_usage_events
  add constraint site_usage_events_country_code_check
    check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  add constraint site_usage_events_region_check
    check (region is null or (char_length(region) between 1 and 64 and region !~ '[[:cntrl:]]' and btrim(region) <> '')),
  add constraint site_usage_events_city_check
    check (city is null or (char_length(city) between 1 and 64 and city !~ '[[:cntrl:]]' and btrim(city) <> ''));

alter table product_analytics.events
  add column if not exists country_code text,
  add column if not exists region text,
  add column if not exists city text;

alter table product_analytics.events
  drop constraint if exists product_analytics_events_country_code_check,
  drop constraint if exists product_analytics_events_region_check,
  drop constraint if exists product_analytics_events_city_check;
alter table product_analytics.events
  add constraint product_analytics_events_country_code_check
    check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  add constraint product_analytics_events_region_check
    check (region is null or (char_length(region) between 1 and 64 and region !~ '[[:cntrl:]]' and btrim(region) <> '')),
  add constraint product_analytics_events_city_check
    check (city is null or (char_length(city) between 1 and 64 and city !~ '[[:cntrl:]]' and btrim(city) <> ''));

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
    'home', 'editor', 'score', 'help', 'changelog', 'labs', 'classroom', 'scores', 'm', 'other'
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
          'language', 'utm_source', 'utm_medium', 'utm_campaign', 'first_source', 'version',
          'country_code', 'region', 'city'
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
          or (event ? 'utm_campaign' and coalesce(event->>'utm_campaign', '') !~ utm_pattern)
          or (event ? 'country_code' and coalesce(event->>'country_code', '') !~ '^[A-Z]{2}$')
          or (event ? 'region' and (
            jsonb_typeof(event->'region') <> 'string'
            or char_length(event->>'region') not between 1 and 64
            or event->>'region' ~ '[[:cntrl:]]'
            or btrim(event->>'region') = ''
          ))
          or (event ? 'city' and (
            jsonb_typeof(event->'city') <> 'string'
            or char_length(event->>'city') not between 1 and 64
            or event->>'city' ~ '[[:cntrl:]]'
            or btrim(event->>'city') = ''
          )) then
          continue;
        end if;
        insert into public.site_usage_events (
          id_hash, id, visit_id, happened_at, received_at, kind, page, source, browser, os, device, screen,
          language, utm_source, utm_medium, utm_campaign, first_source, version, country_code, region, city
        )
        values (
          browser_key, (event->>'id')::uuid, v_visit, v_occurred, receipt, 'visit', v_page,
          event->>'source', event->>'browser', event->>'os', event->>'device', event->>'screen',
          event->>'language', event->>'utm_source', event->>'utm_medium', event->>'utm_campaign',
          event->>'first_source', event->>'version', event->>'country_code', event->>'region', event->>'city'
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
      v.utm_source, v.utm_medium, v.utm_campaign, v.country_code, v.region, v.city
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
  ), country_group as (
    select coalesce(country_code, 'unknown') as key, count(*)::int as total from visits group by 1
  ), region_group as (
    select coalesce(region, 'unknown') as key, count(*)::int as total from visits group by 1
  ), city_group as (
    select coalesce(city, 'unknown') as key, count(*)::int as total from visits group by 1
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
    union all select 'countries', key, total from country_group
    union all select 'regions', key, total from region_group
    union all select 'cities', key, total from city_group
  ), breakdown_json as (
    select fields.field, coalesce(grouped.rows, '[]'::jsonb) as rows
    from (values
      ('pages'), ('sources'), ('firstSources'), ('versions'),
      ('utmSources'), ('utmMediums'), ('utmCampaigns'),
      ('devices'), ('browsers'), ('os'), ('screens'), ('languages'),
      ('countries'), ('regions'), ('cities')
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
      'countries', (select rows from breakdown_json where field = 'countries'),
      'regions', (select rows from breakdown_json where field = 'regions'),
      'cities', (select rows from breakdown_json where field = 'cities'),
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

create or replace function public.record_product_analytics(p_browser uuid, p_events jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  receipt timestamptz := now();
  browser_key bytea := product_analytics.browser_key(p_browser);
  seen integer;
  duplicates integer := 0;
  rejected integer := 0;
  delayed integer := 0;
  occurred timestamptz;
  event jsonb;
  v_kind text;
  v_phase text;
  v_format text;
  existing_practice_id uuid;
  existing_minutes text;
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
  version_pattern constant text := '^v?[0-9]+\.[0-9]+\.[0-9]+$';
  feature_values constant text[] := array[
    'transpose', 'loop', 'tempo', 'metronome', 'lyrics',
    'accompaniment', 'timbre', 'recording', 'scoring', 'practice_history'
  ];
  minutes_values constant text[] := array['lt5', '5to15', '15to30', '30to60', 'gte60'];
begin
  if p_browser is null or p_browser::text !~ uuid_pattern or jsonb_typeof(p_events) is distinct from 'array'
    or length(p_events::text) > 16000 then
    raise exception 'Invalid batch' using errcode = '22023';
  end if;
  if jsonb_array_length(p_events) not between 1 and 20 then
    raise exception 'Invalid batch size' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(encode(browser_key, 'hex'), 0));
  if exists (select 1 from product_analytics.revocations where browser = browser_key) then
    return;
  end if;
  select count(*) into seen from product_analytics.events
    where browser = browser_key and received_at >= receipt - interval '24 hours';

  for event in select value from jsonb_array_elements(p_events) loop
    if jsonb_typeof(event) <> 'object' then
      rejected := rejected + 1;
      continue;
    end if;
    v_kind := event->>'kind';
    v_phase := coalesce(event->>'phase', 'seen');
    v_format := event->>'format';
    if (event - array[
        'id', 'at', 'visit', 'kind', 'phase', 'attempt', 'entry', 'source', 'device',
        'reason', 'cache', 'duration', 'format', 'first_source', 'version', 'feature', 'minutes',
        'country_code', 'region', 'city'
      ]) <> '{}'::jsonb
      or coalesce(event->>'id', '') !~ uuid_pattern
      or coalesce(event->>'visit', '') !~ uuid_pattern
      or coalesce(event->>'at', '') !~ '^[0-9]{13}$'
      or v_kind is null or v_kind not in ('visit', 'tool', 'play', 'save', 'recognition', 'export', 'feature', 'practice', 'share')
      or (v_kind in ('visit', 'tool', 'feature', 'practice') and event ? 'attempt')
      or (v_kind in ('play', 'save', 'recognition', 'export', 'share')
          and coalesce(event->>'attempt', '') !~ uuid_pattern)
      or (v_kind in ('visit', 'tool', 'feature', 'practice') and v_phase <> 'seen')
      or (v_kind in ('play', 'save', 'recognition', 'export', 'share') and not (
        v_phase in ('start', 'success', 'failure', 'cancel')
        or (v_kind = 'recognition' and v_phase = 'applied')
      ))
      or (v_kind = 'visit' and (
        coalesce(event->>'entry', '') not in ('home', 'editor', 'score', 'content', 'm')
        or coalesce(event->>'source', '') not in ('search', 'share', 'external', 'direct')
        or coalesce(event->>'device', '') not in ('mobile', 'desktop', 'tablet')
        or (event ? 'first_source' and coalesce(event->>'first_source', '') not in ('search', 'share', 'external', 'direct'))
        or (event ? 'version' and coalesce(event->>'version', '') !~ version_pattern)
        or (event ? 'country_code' and coalesce(event->>'country_code', '') !~ '^[A-Z]{2}$')
        or (event ? 'region' and (
          jsonb_typeof(event->'region') <> 'string'
          or char_length(event->>'region') not between 1 and 64
          or event->>'region' ~ '[[:cntrl:]]'
          or btrim(event->>'region') = ''
        ))
        or (event ? 'city' and (
          jsonb_typeof(event->'city') <> 'string'
          or char_length(event->>'city') not between 1 and 64
          or event->>'city' ~ '[[:cntrl:]]'
          or btrim(event->>'city') = ''
        ))
      ))
      or (v_kind <> 'visit' and event ?| array[
        'entry', 'source', 'device', 'first_source', 'version', 'country_code', 'region', 'city'
      ])
      or (v_kind = 'feature' and coalesce(event->>'feature', '') <> all(feature_values))
      or (v_kind <> 'feature' and event ? 'feature')
      or (v_kind = 'practice' and coalesce(event->>'minutes', '') <> all(minutes_values))
      or (v_kind <> 'practice' and event ? 'minutes')
      or (v_kind in ('feature', 'practice') and event ?| array['reason', 'cache', 'duration', 'format'])
      or (v_kind = 'share' and coalesce(v_format, '') not in ('card', 'link', 'invite'))
      or (v_kind = 'export' and coalesce(v_format, '') not in ('png', 'pdf', 'text', 'print'))
      or (v_kind not in ('export', 'share') and event ? 'format')
      or (event ? 'reason' and (
        v_phase <> 'failure' or coalesce(event->>'reason', '') not in
          ('invalid_score', 'audio', 'storage', 'duplicate', 'invalid_image', 'model', 'timeout', 'processing', 'generation')
      ))
      or (event ? 'cache' and (v_kind <> 'recognition' or coalesce(event->>'cache', '') not in ('warm', 'cold', 'unknown')))
      or (event ? 'duration' and (
        v_kind <> 'recognition' or v_phase <> 'success' or coalesce(event->>'duration', '') not in ('lt2', '2to5', '5to15', '15to30', 'gte30')
      )) then
      rejected := rejected + 1;
      continue;
    end if;

    occurred := to_timestamp((event->>'at')::double precision / 1000);
    if occurred < receipt - interval '48 hours' or occurred > receipt + interval '5 minutes' then
      rejected := rejected + 1;
      continue;
    end if;
    if seen >= 240 then
      rejected := rejected + 1;
      continue;
    end if;

    insert into product_analytics.browsers (id, first_at, last_at) values (browser_key, occurred, receipt)
    on conflict (id) do nothing;

    if v_kind = 'practice' then
      select e.id, e.minutes into existing_practice_id, existing_minutes
      from product_analytics.events e
      where e.browser = browser_key and e.kind = 'practice'
        and (e.happened_at at time zone 'Asia/Shanghai')::date = (occurred at time zone 'Asia/Shanghai')::date
      limit 1;
      if existing_practice_id is not null then
        if existing_minutes = event->>'minutes' then
          duplicates := duplicates + 1;
          continue;
        end if;
        update product_analytics.events
          set minutes = event->>'minutes', happened_at = occurred, received_at = receipt
          where browser = browser_key and id = existing_practice_id;
        update product_analytics.browsers
          set first_at = least(first_at, occurred), last_at = greatest(last_at, receipt)
          where id = browser_key;
        seen := seen + 1;
        continue;
      end if;
      insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, minutes)
      values (browser_key, (event->>'id')::uuid, occurred, receipt, (event->>'visit')::uuid,
        'practice', 'seen', event->>'minutes')
      on conflict do nothing;
      if not found then
        duplicates := duplicates + 1;
        continue;
      end if;
      update product_analytics.browsers
        set first_at = least(first_at, occurred), last_at = greatest(last_at, receipt)
        where id = browser_key;
      seen := seen + 1;
      if receipt - occurred >= interval '1 hour' then delayed := delayed + 1; end if;
      continue;
    end if;

    insert into product_analytics.events (
      browser, id, happened_at, received_at, visit, kind, phase, attempt,
      entry, source, device, reason, cache, duration, format, first_source, version, feature,
      country_code, region, city
    )
    values (
      browser_key, (event->>'id')::uuid, occurred, receipt, (event->>'visit')::uuid, v_kind, v_phase,
      (event->>'attempt')::uuid, event->>'entry', event->>'source', event->>'device', event->>'reason',
      event->>'cache', event->>'duration', v_format, event->>'first_source', event->>'version', event->>'feature',
      event->>'country_code', event->>'region', event->>'city'
    )
    on conflict do nothing;

    if not found then
      duplicates := duplicates + 1;
      continue;
    end if;

    update product_analytics.browsers
    set first_at = least(first_at, occurred), last_at = greatest(last_at, receipt)
    where id = browser_key;

    if product_analytics.is_use(v_kind, v_phase, v_format) then
      update product_analytics.browsers
      set first_use = occurred, first_feature = v_kind
      where id = browser_key and (first_use is null or (occurred, v_kind) < (first_use, first_feature));
    end if;
    seen := seen + 1;
    if receipt - occurred >= interval '1 hour' then delayed := delayed + 1; end if;
  end loop;

  if duplicates + rejected + delayed > 0 then
    insert into product_analytics.quality (day, duplicates, rejected, delayed)
    values ((receipt at time zone 'Asia/Shanghai')::date, duplicates, rejected, delayed)
    on conflict (day) do update set
      duplicates = product_analytics.quality.duplicates + excluded.duplicates,
      rejected = product_analytics.quality.rejected + excluded.rejected,
      delayed = product_analytics.quality.delayed + excluded.delayed;
  end if;
end;
$$;

revoke all on function public.record_product_analytics(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_product_analytics(uuid, jsonb) to anon;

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
    select v.first_source, v.version, v.country_code, v.region, v.city,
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
  ), geo_country_rows as (
    select jsonb_agg(to_jsonb(x) order by x.key) as rows from (
      select coalesce(country_code, 'unknown') as key, count(*) as total,
        count(*) filter (where entered) as entered,
        count(*) filter (where entered and used) as completed
      from visits group by 1
    ) x
  ), geo_region_rows as (
    select jsonb_agg(to_jsonb(x) order by x.key) as rows from (
      select coalesce(region, 'unknown') as key, count(*) as total,
        count(*) filter (where entered) as entered,
        count(*) filter (where entered and used) as completed
      from visits group by 1
    ) x
  ), geo_city_rows as (
    select jsonb_agg(to_jsonb(x) order by x.key) as rows from (
      select coalesce(city, 'unknown') as key, count(*) as total,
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
    'geoCountries', coalesce((select rows from geo_country_rows), '[]'::jsonb),
    'geoRegions', coalesce((select rows from geo_region_rows), '[]'::jsonb),
    'geoCities', coalesce((select rows from geo_city_rows), '[]'::jsonb),
    'featureUsage', coalesce((
      select jsonb_agg(to_jsonb(f) order by f.key)
      from feature_rows f
    ), '[]'::jsonb),
    'practice', (select data from practice_json)
  )
$$;

revoke all on function product_analytics.ops_insights(date) from public, anon, authenticated;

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
