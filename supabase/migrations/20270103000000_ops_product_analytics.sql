begin;

-- ============================================================
-- 运营统计第一批：产品侧长期指标与事件协议 v2
--
-- 新增字段只保存枚举/分档：first_source、version、feature、minutes。
-- 新增事件：feature（功能使用）、practice（每日练习摘要）、share（分享任务）。
-- 报告追加增长账本、活跃分布、队列留存、首次价值、来源/版本分组与练习深度。
-- ============================================================

alter table product_analytics.events
  add column if not exists first_source text,
  add column if not exists version text,
  add column if not exists feature text,
  add column if not exists minutes text;

drop index if exists product_analytics.product_analytics_events_semantic;
create unique index product_analytics_events_semantic
  on product_analytics.events
  (browser, visit, kind, phase, coalesce(attempt, visit), coalesce(feature, ''))
  where kind <> 'practice';

create unique index if not exists product_analytics_events_practice_day
  on product_analytics.events
  (browser, ((happened_at at time zone 'Asia/Shanghai')::date))
  where kind = 'practice';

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
        or coalesce(event->>'device', '') not in ('mobile', 'desktop')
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
    select case
      when (new_count between 1 and 19) or (retained_count between 1 and 19)
        or (resurrected_count between 1 and 19) or (churned_count between 1 and 19) then null
      else jsonb_build_object(
        'current', current_total,
        'previous', previous_total,
        'new', new_count,
        'retained', retained_count,
        'resurrected', resurrected_count,
        'churned', churned_count,
        'quickRatio', case when churned_count = 0 then null
          else round(((new_count + resurrected_count)::numeric / churned_count), 2) end
      )
    end as data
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
      'sevenDays', case when (select count(*) from days7) = 0
        or product_analytics.safe_breakdown((select rows from distribution7)) is null then null
        else jsonb_build_object('total', (select count(*) from days7), 'buckets', (select rows from distribution7)) end,
      'twentyEightDays', case when (select count(*) from days28) = 0
        or product_analytics.safe_breakdown((select rows from distribution28)) is null then null
        else jsonb_build_object('total', (select count(*) from days28), 'buckets', (select rows from distribution28)) end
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
      'active', case when (select total from practice_active) between 1 and 19 then null
        else (select total from practice_active) end,
      'sevenDays', case when (select count(*) from practice_days7) = 0
        or product_analytics.safe_breakdown((select rows from practice_dist7)) is null then null
        else jsonb_build_object(
          'total', (select count(*) from practice_days7),
          'buckets', (select rows from practice_dist7)
        ) end,
      'twentyEightDays', case when (select count(*) from practice_days28) = 0
        or product_analytics.safe_breakdown((select rows from practice_dist28)) is null then null
        else jsonb_build_object(
          'total', (select count(*) from practice_days28),
          'buckets', (select rows from practice_dist28)
        ) end,
      'streaks', case when (select count(*) from practice_streaks) = 0
        or product_analytics.safe_breakdown((select rows from practice_streak_rows)) is null then null
        else jsonb_build_object(
          'total', (select count(*) from practice_streaks),
          'buckets', (select rows from practice_streak_rows)
        ) end,
      'minutes', case when (select count(*) from practice_events where day between p_end - 6 and p_end) = 0
        or product_analytics.safe_breakdown((select rows from practice_minutes)) is null then null
        else jsonb_build_object(
          'total', (select count(*) from practice_events where day between p_end - 6 and p_end),
          'buckets', (select rows from practice_minutes)
        ) end
    ) as data
  )
  select jsonb_build_object(
    'growth', (select data from growth_json),
    'activity', (select data from activity_json),
    'cohorts', coalesce((select jsonb_agg(row order by cohort_week) from cohort_rows), '[]'::jsonb),
    'firstValue', case when (select count(*) from first_value) = 0
      or product_analytics.safe_breakdown((select rows from first_value_rows)) is null then null
      else jsonb_build_object(
        'total', (select count(*) from first_value),
        'buckets', (select rows from first_value_rows)
      ) end,
    'firstSources', product_analytics.safe_breakdown((select rows from first_source_rows)),
    'versions', product_analytics.safe_breakdown((select rows from version_rows)),
    'featureUsage', coalesce((
      select jsonb_agg(case when f.total < 20 then jsonb_build_object('key', f.key) else to_jsonb(f) end order by f.key)
      from feature_rows f
    ), '[]'::jsonb),
    'practice', (select data from practice_json)
  )
$$;

revoke all on function product_analytics.ops_insights(date) from public, anon, authenticated;

create or replace function product_analytics.latest_report() returns jsonb
language sql stable set search_path = '' as $$
  select current_report.payload || jsonb_build_object(
    'generatedAt', current_report.generated_at,
    'earlyActivation', product_analytics.early_activation(),
    'earlyActive', product_analytics.early_active(),
    'history', coalesce((
      select jsonb_agg(jsonb_build_object(
        'endDate', h.end_day::text,
        'active', h.payload->'active',
        'activation', h.payload->'activation',
        'retention', h.payload->'retention',
        'taskRate', case when jsonb_typeof(h.payload->'tasks') = 'array' then (
          select case when coalesce(sum((t->>'total')::bigint), 0) > 0
            then jsonb_build_object(
              'total', coalesce(sum((t->>'total')::bigint), 0),
              'completed', coalesce(sum((t->>'completed')::bigint), 0)
            )
            else null end
          from jsonb_array_elements(h.payload->'tasks') t
          where t ? 'total'
        ) else null end
      ) order by h.end_day)
      from (
        select r.end_day, r.payload from product_analytics.reports r
        order by r.end_day desc limit 90
      ) h
    ), '[]'::jsonb),
    'previous', case when prior.payload->>'hasFullWindow' = 'true' then jsonb_build_object(
      'activation', prior.payload->'activation',
      'retention', prior.payload->'retention',
      'tasks', prior.payload->'tasks'
    ) end
  )
  from product_analytics.reports current_report
  left join product_analytics.reports prior on prior.end_day = current_report.end_day - 7
  order by current_report.end_day desc
  limit 1
$$;

revoke all on function product_analytics.latest_report() from public, anon, authenticated;

create or replace function product_analytics.refresh_reports() returns void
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
  values (
    settled,
    now(),
    product_analytics.build_report(settled) || product_analytics.ops_insights(settled)
  )
  on conflict (end_day) do update set generated_at = excluded.generated_at, payload = excluded.payload;
end;
$$;

revoke all on function public.record_product_analytics(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.record_product_analytics(uuid, jsonb) to anon;

select product_analytics.refresh_reports();

notify pgrst, 'reload schema';
commit;
