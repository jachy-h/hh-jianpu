begin;

-- ============================================================
-- M 站接入开发者看板统计
--
-- 1. 站点访问明细页面类别增加 m（M 站）。
-- 2. 产品到访入口类别增加 m（M 站）。
-- ============================================================

alter table public.site_usage_events
  drop constraint if exists site_usage_events_page_check;
alter table public.site_usage_events
  add constraint site_usage_events_page_check check (page in (
    'home', 'editor', 'score', 'help', 'changelog', 'labs', 'classroom', 'scores', 'm', 'other'
  ));

alter table public.site_usage_vitals
  drop constraint if exists site_usage_vitals_page_check;
alter table public.site_usage_vitals
  add constraint site_usage_vitals_page_check check (page in (
    'home', 'editor', 'score', 'help', 'changelog', 'labs', 'classroom', 'scores', 'm', 'other'
  ));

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
        'reason', 'cache', 'duration', 'format', 'first_source', 'version', 'feature', 'minutes'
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
      ))
      or (v_kind <> 'visit' and event ?| array['entry', 'source', 'device', 'first_source', 'version'])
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
      entry, source, device, reason, cache, duration, format, first_source, version, feature
    )
    values (
      browser_key, (event->>'id')::uuid, occurred, receipt, (event->>'visit')::uuid, v_kind, v_phase,
      (event->>'attempt')::uuid, event->>'entry', event->>'source', event->>'device', event->>'reason',
      event->>'cache', event->>'duration', v_format, event->>'first_source', event->>'version', event->>'feature'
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

notify pgrst, 'reload schema';

commit;
