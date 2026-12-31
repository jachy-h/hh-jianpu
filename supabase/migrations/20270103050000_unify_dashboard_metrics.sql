begin;

-- ============================================================
-- 看板口径统一（第一阶段）
-- 1. 产品访问设备增加 tablet，与站点设备枚举统一：
--    mobile / desktop / tablet（由共享 UA 分类函数生成）。
-- 2. 产品留存统一为自然周队列 W1：按首次有效使用自然周分组，
--    W1 = 后续第 1 个自然周内再次有效使用；次周留存率取最新成熟队列 W1。
--    重建 90 天内已结算快照，保证趋势与当前卡片一致。
-- ============================================================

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
        coalesce(event->>'entry', '') not in ('home', 'editor', 'score', 'content')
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
  ), cohort_members as (
    select b.id as browser,
      date_trunc('week', (b.first_use at time zone 'Asia/Shanghai')::date::timestamp)::date as cohort_week
    from observed b
    where b.first_use is not null
      and date_trunc('week', (b.first_use at time zone 'Asia/Shanghai')::date::timestamp)::date
          between date_trunc('week', (p_end - 84)::timestamp)::date
              and date_trunc('week', p_end::timestamp)::date
  ), cohort_sizes as (
    select cohort_week, count(*)::bigint as total from cohort_members group by cohort_week
  ), retention_weeks as (
    select cs.cohort_week::date as key, cs.total,
      (select count(*)::bigint
       from cohort_members m
       join product_analytics.events e on e.browser = m.browser
       where m.cohort_week = cs.cohort_week
         and e.happened_at >= ((cs.cohort_week + 7)::timestamp at time zone 'Asia/Shanghai')
         and e.happened_at < ((cs.cohort_week + 14)::timestamp at time zone 'Asia/Shanghai')
         and product_analytics.is_use(e.kind, e.phase, e.format)) as completed
    from cohort_sizes cs
    where cs.cohort_week + 13 <= p_end
  ), latest_retention as (
    select total, completed from retention_weeks order by key desc limit 1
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
    'hasRetentionWindow', exists (select 1 from retention_weeks),
    'active', to_jsonb(active), 'activation', to_jsonb(firsts),
    'retention', coalesce((select jsonb_build_object('total', total, 'completed', completed) from latest_retention),
      jsonb_build_object('total', 0, 'completed', 0)),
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
  from active, firsts, quality
$$;



revoke all on function public.record_product_analytics(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_product_analytics(uuid, jsonb) to anon;
revoke all on function product_analytics.build_report(date) from public, anon, authenticated;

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
