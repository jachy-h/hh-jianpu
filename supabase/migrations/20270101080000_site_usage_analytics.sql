begin;

-- ============================================================
-- 默认开启的站点访问明细：页面浏览、访问会话、来源/环境与 Web Vitals
--
-- 只保存规范化枚举和分档，不保存完整 URL、查询参数、UA、IP 或地理位置。
-- 明细最多保留 90 天；公开接口只返回聚合结果。
-- ============================================================

create table public.site_usage_events (
  id_hash text not null check (id_hash ~ '^[0-9a-f]{64}$'),
  id uuid not null,
  visit_id uuid not null,
  happened_at timestamptz not null,
  received_at timestamptz not null default now(),
  kind text not null check (kind in ('visit', 'pageview', 'leave')),
  page text not null check (page in (
    'home', 'editor', 'score', 'help', 'changelog', 'labs', 'classroom', 'scores', 'other'
  )),
  source text check (source in ('search', 'share', 'external', 'direct')),
  browser text check (browser in ('chrome', 'safari', 'firefox', 'edge', 'other')),
  os text check (os in ('windows', 'macos', 'ios', 'android', 'linux', 'other')),
  device text check (device in ('mobile', 'desktop', 'tablet')),
  screen text check (screen in ('lt360', '360to430', '431to768', '769to1024', 'gt1024')),
  language text check (language in ('zh', 'en', 'other')),
  utm_source text check (utm_source ~ '^[a-z0-9][a-z0-9._~-]{0,63}$'),
  utm_medium text check (utm_medium ~ '^[a-z0-9][a-z0-9._~-]{0,63}$'),
  utm_campaign text check (utm_campaign ~ '^[a-z0-9][a-z0-9._~-]{0,63}$'),
  primary key (id_hash, id)
);

create unique index site_usage_events_visit_once
  on public.site_usage_events (id_hash, visit_id) where kind = 'visit';
create index site_usage_events_happened on public.site_usage_events (happened_at);
create index site_usage_events_visit on public.site_usage_events (id_hash, visit_id);

create table public.site_usage_vitals (
  id_hash text not null check (id_hash ~ '^[0-9a-f]{64}$'),
  id uuid not null,
  visit_id uuid not null,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  page text not null check (page in (
    'home', 'editor', 'score', 'help', 'changelog', 'labs', 'classroom', 'scores', 'other'
  )),
  device text not null check (device in ('mobile', 'desktop', 'tablet')),
  metric text not null check (metric in ('LCP', 'INP', 'CLS', 'FCP', 'TTFB')),
  value double precision not null check (value >= 0 and value < 1e9),
  primary key (id_hash, id)
);

create index site_usage_vitals_occurred on public.site_usage_vitals (occurred_at);

alter table public.site_usage_events enable row level security;
alter table public.site_usage_vitals enable row level security;
revoke all on public.site_usage_events, public.site_usage_vitals from public, anon, authenticated;

create function public.record_site_usage_events(p_browser_id uuid, p_events jsonb) returns void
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
          'language', 'utm_source', 'utm_medium', 'utm_campaign'
        ]) <> '{}'::jsonb
          or coalesce(event->>'source', '') not in ('search', 'share', 'external', 'direct')
          or coalesce(event->>'browser', '') not in ('chrome', 'safari', 'firefox', 'edge', 'other')
          or coalesce(event->>'os', '') not in ('windows', 'macos', 'ios', 'android', 'linux', 'other')
          or coalesce(event->>'device', '') not in ('mobile', 'desktop', 'tablet')
          or coalesce(event->>'screen', '') not in ('lt360', '360to430', '431to768', '769to1024', 'gt1024')
          or coalesce(event->>'language', '') not in ('zh', 'en', 'other')
          or (event ? 'utm_source' and coalesce(event->>'utm_source', '') !~ utm_pattern)
          or (event ? 'utm_medium' and coalesce(event->>'utm_medium', '') !~ utm_pattern)
          or (event ? 'utm_campaign' and coalesce(event->>'utm_campaign', '') !~ utm_pattern) then
          continue;
        end if;
        insert into public.site_usage_events (
          id_hash, id, visit_id, happened_at, received_at, kind, page, source, browser, os, device, screen,
          language, utm_source, utm_medium, utm_campaign
        )
        values (
          browser_key, (event->>'id')::uuid, v_visit, v_occurred, receipt, 'visit', v_page,
          event->>'source', event->>'browser', event->>'os', event->>'device', event->>'screen',
          event->>'language', event->>'utm_source', event->>'utm_medium', event->>'utm_campaign'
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

create function public.purge_expired_site_usage_events() returns void
language sql security definer set search_path = '' as $$
  delete from public.site_usage_events where happened_at < now() - interval '90 days';
  delete from public.site_usage_vitals where occurred_at < now() - interval '90 days';
$$;

revoke all on function public.purge_expired_site_usage_events() from public, anon, authenticated;

-- 明细分组样本少于 20 时整体隐藏，避免与合计或相邻行作差得到小样本。
create function public.site_usage_safe_breakdown(rows jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when exists (
    select 1 from jsonb_array_elements(rows) item where (item->>'total')::bigint between 1 and 19
  ) then null else rows end
$$;

revoke all on function public.site_usage_safe_breakdown(jsonb) from public, anon, authenticated;

create function public.get_public_site_usage_insights() returns jsonb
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
      'pages', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from pages_group),
      'sources', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from source_group),
      'utmSources', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from utm_source_group),
      'utmMediums', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from utm_medium_group),
      'utmCampaigns', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from utm_campaign_group),
      'devices', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from device_group),
      'browsers', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from browser_group),
      'os', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from os_group),
      'screens', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from screen_group),
      'languages', (select public.site_usage_safe_breakdown(coalesce(jsonb_agg(jsonb_build_object('key', key, 'total', total) order by total desc, key), '[]'::jsonb)) from language_group)
    ),
    'vitals', coalesce((
      select jsonb_object_agg(metric, jsonb_build_object('samples', samples, 'p75', p75))
      from vital_stats
    ), '{}'::jsonb)
  )
$$;

revoke all on function public.get_public_site_usage_insights() from public, anon, authenticated;
grant execute on function public.get_public_site_usage_insights() to anon, authenticated;

do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('hh-site-usage-cleanup', '20 * * * *', 'select public.purge_expired_site_usage_events()');
  end if;
end;
$$;

commit;
