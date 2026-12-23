begin;

create schema product_analytics;
revoke all on schema product_analytics from public, anon, authenticated;

create table product_analytics.maintainers (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table product_analytics.browsers (
  id bytea primary key,
  first_at timestamptz not null,
  first_use timestamptz,
  first_feature text,
  last_at timestamptz not null
);

create table product_analytics.revocations (
  browser bytea primary key,
  revoked_at timestamptz not null default now()
);

create table product_analytics.events (
  browser bytea not null references product_analytics.browsers(id) on delete cascade,
  id uuid not null,
  happened_at timestamptz not null,
  received_at timestamptz not null,
  visit uuid not null,
  kind text not null,
  phase text not null,
  attempt uuid,
  entry text,
  source text,
  device text,
  reason text,
  cache text,
  duration text,
  format text,
  primary key (browser, id)
);
create index product_analytics_events_window on product_analytics.events (happened_at);
create index product_analytics_events_received on product_analytics.events (browser, received_at);
create unique index product_analytics_events_semantic on product_analytics.events
  (browser, visit, kind, phase, coalesce(attempt, visit));

create table product_analytics.quality (
  day date primary key,
  duplicates bigint not null default 0,
  rejected bigint not null default 0,
  delayed bigint not null default 0
);

create table product_analytics.reports (
  end_day date primary key,
  generated_at timestamptz not null,
  payload jsonb not null
);

alter table product_analytics.maintainers enable row level security;
alter table product_analytics.browsers enable row level security;
alter table product_analytics.revocations enable row level security;
alter table product_analytics.events enable row level security;
alter table product_analytics.quality enable row level security;
alter table product_analytics.reports enable row level security;

create function product_analytics.browser_key(p_browser uuid) returns bytea
language sql immutable strict set search_path = '' as $$
  select sha256(convert_to('hh-jianpu:product-analytics:v1:' || p_browser::text, 'UTF8'))
$$;

create function product_analytics.is_use(kind text, phase text, format text) returns boolean
language sql immutable set search_path = '' as $$
  select (kind in ('play', 'save') and phase = 'success')
    or (kind = 'recognition' and phase = 'applied')
    or (kind = 'export' and phase = 'success' and format <> 'print')
$$;

create function public.record_product_analytics(p_browser uuid, p_events jsonb) returns void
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
  uuid_pattern constant text := '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$';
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
    v_kind := event->>'kind';
    v_phase := coalesce(event->>'phase', 'seen');
    v_format := event->>'format';
    if jsonb_typeof(event) <> 'object'
      or (event - array['id', 'at', 'visit', 'kind', 'phase', 'attempt', 'entry', 'source', 'device', 'reason', 'cache', 'duration', 'format']) <> '{}'::jsonb
      or coalesce(event->>'id', '') !~ uuid_pattern
      or coalesce(event->>'visit', '') !~ uuid_pattern
      or coalesce(event->>'at', '') !~ '^[0-9]{13}$'
      or v_kind is null or v_kind not in ('visit', 'tool', 'play', 'save', 'recognition', 'export')
      or (v_kind in ('visit', 'tool') and (v_phase <> 'seen' or event ? 'attempt'))
      or (v_kind not in ('visit', 'tool') and (
        coalesce(event->>'attempt', '') !~ uuid_pattern
        or v_phase not in ('start', 'success', 'failure', 'cancel', 'applied')
        or (v_phase = 'applied' and v_kind <> 'recognition')
      ))
      or (v_kind = 'visit' and (
        coalesce(event->>'entry', '') not in ('home', 'editor', 'score', 'content')
        or coalesce(event->>'source', '') not in ('search', 'share', 'external', 'direct')
        or coalesce(event->>'device', '') not in ('mobile', 'desktop')
      ))
      or (v_kind <> 'visit' and event ?| array['entry', 'source', 'device'])
      or (event ? 'reason' and (
        v_phase <> 'failure' or coalesce(event->>'reason', '') not in
          ('invalid_score', 'audio', 'storage', 'duplicate', 'invalid_image', 'model', 'timeout', 'processing', 'generation')
      ))
      or (event ? 'cache' and (v_kind <> 'recognition' or coalesce(event->>'cache', '') not in ('warm', 'cold', 'unknown')))
      or (event ? 'duration' and (
        v_kind <> 'recognition' or v_phase <> 'success' or coalesce(event->>'duration', '') not in ('lt2', '2to5', '5to15', '15to30', 'gte30')
      ))
      or (v_kind = 'export' and coalesce(v_format, '') not in ('png', 'pdf', 'text', 'print'))
      or (v_kind <> 'export' and event ? 'format') then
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

    insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt, entry, source, device, reason, cache, duration, format)
    values (browser_key, (event->>'id')::uuid, occurred, receipt, (event->>'visit')::uuid, v_kind, v_phase,
      (event->>'attempt')::uuid, event->>'entry', event->>'source', event->>'device', event->>'reason',
      event->>'cache', event->>'duration', v_format)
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

create function public.revoke_product_analytics(p_browser uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  browser_key bytea := product_analytics.browser_key(p_browser);
begin
  if p_browser is null then raise exception 'Invalid withdrawal' using errcode = '22023'; end if;
  perform pg_advisory_xact_lock(hashtextextended(encode(browser_key, 'hex'), 0));
  insert into product_analytics.revocations (browser) values (browser_key) on conflict do nothing;
  delete from product_analytics.browsers where id = browser_key;
end;
$$;

-- 每张表使用固定切分。一组中出现小样本时整体隐藏该切分，避免与合计或相邻行作差。
create function product_analytics.safe_breakdown(rows jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when exists (
    select 1 from jsonb_array_elements(rows) item where (item->>'total')::bigint between 1 and 19
  ) then null else rows end
$$;

-- 结算日按北京时间计算，先等待 48 小时补报，再为跨日任务留出 30 分钟。
create function product_analytics.build_report(p_end date) returns jsonb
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
  ), acquisition_groups as (
    select dimension, product_analytics.safe_breakdown(jsonb_agg(to_jsonb(a) - 'dimension' order by key)) as rows
    from acquisitions a group by dimension
  ), task_device_groups as (
    select kind, product_analytics.safe_breakdown(jsonb_agg(to_jsonb(d) - 'kind' order by key)) as rows
    from task_devices d group by kind
  ), reason_groups as (
    select kind, product_analytics.safe_breakdown(jsonb_agg(to_jsonb(r) - 'kind' order by key)) as rows
    from reasons r group by kind
  ), duration_groups as (
    select cache, product_analytics.safe_breakdown(jsonb_agg(to_jsonb(d) - 'cache' order by key)) as rows
    from durations d group by cache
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
    'firstTasks', (select product_analytics.safe_breakdown(jsonb_agg(to_jsonb(a) order by key)) from activation_split a),
    'acquisition', coalesce((select jsonb_object_agg(dimension, rows) from acquisition_groups), '{}'::jsonb),
    'tasks', coalesce((select jsonb_agg(
      case when t.total < 20 then jsonb_build_object('key', t.key) else to_jsonb(t) end order by t.key
    ) from task_totals t), '[]'::jsonb),
    'taskDevices', coalesce((select jsonb_object_agg(kind, rows) from task_device_groups), '{}'::jsonb),
    'reasons', coalesce((select jsonb_object_agg(kind, rows) from reason_groups), '{}'::jsonb),
    'durations', coalesce((select jsonb_object_agg(cache, rows) from duration_groups), '{}'::jsonb),
    'features', coalesce((select jsonb_agg(case when f.total < 20 then jsonb_build_object('key', f.key) else to_jsonb(f) end order by f.key) from features f), '[]'::jsonb),
    'quality', to_jsonb(quality)
  )
  from active, firsts, retention, quality
$$;

create function product_analytics.refresh_reports() returns void
language plpgsql security definer set search_path = '' as $$
declare
  settled date := ((now() - interval '48 hours 30 minutes') at time zone 'Asia/Shanghai')::date - 1;
begin
  perform pg_advisory_xact_lock(hashtextextended('hh-jianpu:product-analytics:reports', 0));
  delete from product_analytics.events where happened_at < now() - interval '90 days';
  delete from product_analytics.browsers where last_at < now() - interval '90 days';
  delete from product_analytics.revocations where revoked_at < now() - interval '90 days';
  delete from product_analytics.quality where day < (now() at time zone 'Asia/Shanghai')::date - 90;
  insert into product_analytics.reports (end_day, generated_at, payload)
  values (settled, now(), product_analytics.build_report(settled))
  on conflict (end_day) do update set generated_at = excluded.generated_at, payload = excluded.payload;
end;
$$;

create function public.get_product_analytics_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from product_analytics.maintainers m where m.user_id = auth.uid()) then
    raise exception 'Maintainer access required' using errcode = '42501';
  end if;

  return (
    select current_report.payload || jsonb_build_object(
      'generatedAt', current_report.generated_at,
      'previous', case when prior.payload->>'hasFullWindow' = 'true' then jsonb_build_object(
        'activation', prior.payload->'activation', 'retention', prior.payload->'retention', 'tasks', prior.payload->'tasks'
      ) end
    )
    from product_analytics.reports current_report
    left join product_analytics.reports prior on prior.end_day = current_report.end_day - 7
    order by current_report.end_day desc limit 1
  );
end;
$$;

revoke all on function public.record_product_analytics(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.revoke_product_analytics(uuid) from public, anon, authenticated;
revoke all on function public.get_product_analytics_report() from public, anon, authenticated;
grant execute on function public.record_product_analytics(uuid, jsonb), public.revoke_product_analytics(uuid) to anon;
grant execute on function public.get_product_analytics_report() to authenticated;
revoke execute on all functions in schema product_analytics from public, anon, authenticated;

-- pg_cron 由 Supabase 提供。纯 SQL 测试环境可直接调用 refresh_reports()。
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('hh-product-analytics', '40 * * * *', 'select product_analytics.refresh_reports()');
  end if;
end;
$$;

select product_analytics.refresh_reports();
commit;
