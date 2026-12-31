-- 产品统计运营指标与协议 v2 回归。合成数据随事务回滚。
begin;

set local role anon;
do $$
declare
  browser_id uuid := gen_random_uuid();
  visit_id uuid := gen_random_uuid();
  attempt_id uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
  practice_id uuid := gen_random_uuid();
  feature_id uuid := gen_random_uuid();
begin
  perform public.record_product_analytics(browser_id, jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'visit',
      'entry', 'editor', 'source', 'search', 'device', 'desktop', 'first_source', 'share', 'version', 'v0.51.5'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 1000, 'visit', visit_id, 'kind', 'feature',
      'phase', 'seen', 'feature', 'transpose'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 2000, 'visit', visit_id, 'kind', 'feature',
      'phase', 'seen', 'feature', 'loop'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 3000, 'visit', visit_id, 'kind', 'practice',
      'phase', 'seen', 'minutes', 'lt5'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 4000, 'visit', visit_id, 'kind', 'share',
      'phase', 'start', 'attempt', attempt_id, 'format', 'card'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 5000, 'visit', visit_id, 'kind', 'share',
      'phase', 'success', 'attempt', attempt_id, 'format', 'card'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 6000, 'visit', visit_id, 'kind', 'feature',
      'phase', 'seen', 'feature', 'unknown_feature'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 7000, 'visit', visit_id, 'kind', 'practice',
      'phase', 'seen', 'minutes', 'bad_bucket'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 8000, 'visit', visit_id, 'kind', 'visit',
      'entry', 'home', 'source', 'direct', 'device', 'mobile', 'first_source', 'bad_source'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 9000, 'visit', visit_id, 'kind', 'visit',
      'entry', 'home', 'source', 'direct', 'device', 'mobile', 'version', 'not-a-version')
  ));
  -- 同一天练习摘要再次上报只更新档位。
  perform public.record_product_analytics(browser_id, jsonb_build_array(
    jsonb_build_object('id', practice_id, 'at', stamp + 10000, 'visit', visit_id, 'kind', 'practice',
      'phase', 'seen', 'minutes', '5to15')
  ));
  perform public.record_product_analytics(browser_id, jsonb_build_array(
    jsonb_build_object('id', feature_id, 'at', stamp + 11000, 'visit', visit_id, 'kind', 'share',
      'phase', 'failure', 'attempt', gen_random_uuid(), 'format', 'link', 'reason', 'generation')
  ));
end;
$$;
reset role;

do $$
declare
  browser_key bytea;
  result jsonb;
begin
  -- 找到刚写入的浏览器（事务内仅此一条带 feature 的事件）。
  select e.browser into browser_key from product_analytics.events e where e.kind = 'feature' limit 1;
  assert browser_key is not null, '协议 v2 事件未写入';
  assert (select first_source from product_analytics.events where browser = browser_key and kind = 'visit') = 'share', '首访来源未保存';
  assert (select version from product_analytics.events where browser = browser_key and kind = 'visit') = 'v0.51.5', '版本未保存';
  assert (select count(*) from product_analytics.events where browser = browser_key and kind = 'feature') = 2, '功能事件去重或拒绝错误';
  assert (select count(*) from product_analytics.events where browser = browser_key and kind = 'practice') = 1, '每日练习摘要未按日幂等';
  assert (select minutes from product_analytics.events where browser = browser_key and kind = 'practice') = '5to15', '练习摘要未更新到最新档位';
  assert (select count(*) from product_analytics.events where browser = browser_key and kind = 'share' and phase = 'success') = 1, '分享任务成功事件错误';
  assert not exists (
    select 1 from product_analytics.events e
    where e.browser = browser_key and e.kind = 'visit' and e.first_source in ('bad_source')
  ), '非法首访来源未被拒绝';
  result := product_analytics.ops_insights((now() at time zone 'Asia/Shanghai')::date);
  assert result ? 'growth' and result ? 'activity' and result ? 'cohorts' and result ? 'practice', '运营洞察字段缺失';
end;
$$;

set local role anon;
do $$
declare
  tablet_browser uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
begin
  perform public.record_product_analytics(tablet_browser, jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp, 'visit', gen_random_uuid(), 'kind', 'visit',
      'entry', 'editor', 'source', 'direct', 'device', 'tablet', 'first_source', 'direct', 'version', 'v0.51.5')
  ));
end;
$$;
reset role;
do $$
begin
  assert exists (
    select 1 from product_analytics.events e
    where e.kind = 'visit' and e.device = 'tablet'
  ), '产品访问设备未接受 tablet';
end;
$$;

do $$
declare
  day constant date := '2039-11-18';
  started timestamptz := ((day - 6)::timestamp at time zone 'Asia/Shanghai');
  prev_started timestamptz := ((day - 13)::timestamp at time zone 'Asia/Shanghai');
  month_started timestamptz := ((day - 27)::timestamp at time zone 'Asia/Shanghai');
  subject bytea;
  visit_id uuid;
  attempt_id uuid;
  result jsonb;
  i integer;
begin
  for i in 1..20 loop
    -- 新增：当前窗口首次有效使用。
    subject := product_analytics.browser_key(gen_random_uuid());
    visit_id := gen_random_uuid();
    insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
    values (subject, started + interval '10 hours', started + interval '10 hours', 'play', started + interval '10 hours');
    insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt, entry, source, device, first_source, version)
    values
      (subject, gen_random_uuid(), started + interval '10 hours', now(), visit_id, 'visit', 'seen', null, 'score', 'search', 'desktop', 'search', 'v0.51.5'),
      (subject, gen_random_uuid(), started + interval '10 hours', now(), visit_id, 'play', 'success', gen_random_uuid(), null, null, null, null, null);

    -- 留存：上一周期与当前周期都有效使用。
    subject := product_analytics.browser_key(gen_random_uuid());
    visit_id := gen_random_uuid();
    insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
    values (subject, prev_started - interval '1 day', prev_started - interval '1 day', 'play', started + interval '1 day');
    insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt, entry, source, device, first_source, version)
    values
      (subject, gen_random_uuid(), started + interval '1 hour', now(), visit_id, 'visit', 'seen', null, 'editor', 'search', 'desktop', 'search', 'v0.51.5'),
      (subject, gen_random_uuid(), started + interval '1 hour', now(), visit_id, 'play', 'success', gen_random_uuid(), null, null, null, null, null),
      (subject, gen_random_uuid(), prev_started + interval '1 hour', now(), gen_random_uuid(), 'play', 'success', gen_random_uuid(), null, null, null, null, null);

    -- 复活：更早用过，上一周期不活跃，当前周期回来。
    subject := product_analytics.browser_key(gen_random_uuid());
    visit_id := gen_random_uuid();
    insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
    values (subject, month_started - interval '5 days', month_started - interval '5 days', 'play', started + interval '2 hours');
    insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt, entry, source, device, first_source, version)
    values
      (subject, gen_random_uuid(), started + interval '2 hours', now(), visit_id, 'visit', 'seen', null, 'editor', 'search', 'desktop', 'search', 'v0.51.5'),
      (subject, gen_random_uuid(), started + interval '2 hours', now(), visit_id, 'play', 'success', gen_random_uuid(), null, null, null, null, null),
      (subject, gen_random_uuid(), month_started - interval '5 days', now(), gen_random_uuid(), 'play', 'success', gen_random_uuid(), null, null, null, null, null);

    -- 流失：上一周期活跃，当前周期不活跃。
    subject := product_analytics.browser_key(gen_random_uuid());
    insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
    values (subject, month_started - interval '5 days', month_started - interval '5 days', 'play', prev_started + interval '3 hours');
    insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt)
    values (subject, gen_random_uuid(), prev_started + interval '3 hours', now(), gen_random_uuid(), 'play', 'success', gen_random_uuid());
  end loop;

  -- 20 个功能使用属于近 7 日有效使用浏览器；其中 5 个也使用循环。
  for i in 1..20 loop
    select e.browser, e.visit into subject, visit_id
    from product_analytics.events e
    where e.kind = 'visit' and e.entry = 'score'
    order by e.happened_at, e.id
    offset (i - 1) limit 1;
    insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, feature)
    values (subject, gen_random_uuid(), started + interval '4 hours', now(), visit_id, 'feature', 'seen', 'transpose');
    if i <= 5 then
      insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, feature)
      values (subject, gen_random_uuid(), started + interval '4 hours', now(), visit_id, 'feature', 'seen', 'loop');
    end if;
  end loop;

  -- 首次价值队列：20 个在 1–24 小时内转化的浏览器。
  for i in 1..20 loop
    subject := product_analytics.browser_key(gen_random_uuid());
    insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
    values (
      subject,
      ((day - 10)::timestamp at time zone 'Asia/Shanghai'),
      ((day - 10 + time '02:00')::timestamp at time zone 'Asia/Shanghai'),
      'play', ((day - 10 + time '02:00')::timestamp at time zone 'Asia/Shanghai')
    );
  end loop;

  -- 40 个练习用户：20 人练 1 天（lt5），20 人练 2 天（5to15）。
  for i in 1..40 loop
    subject := product_analytics.browser_key(gen_random_uuid());
    visit_id := gen_random_uuid();
    insert into product_analytics.browsers (id, first_at, last_at)
    values (subject, (day - 5)::timestamp at time zone 'Asia/Shanghai', (day - 4)::timestamp at time zone 'Asia/Shanghai');
    insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, minutes)
    values (
      subject, gen_random_uuid(), ((day - 5 + time '10:00')::timestamp at time zone 'Asia/Shanghai'), now(),
      visit_id, 'practice', 'seen', case when i <= 20 then 'lt5' else '5to15' end
    );
    if i > 20 then
      insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, minutes)
      values (
        subject, gen_random_uuid(), ((day - 4 + time '10:00')::timestamp at time zone 'Asia/Shanghai'), now(),
        visit_id, 'practice', 'seen', '5to15'
      );
    end if;
  end loop;

  result := product_analytics.ops_insights(day);
  assert (result #>> '{growth,new}')::int = 20, '新增分桶错误';
  assert (result #>> '{growth,retained}')::int = 20, '留存分桶错误';
  assert (result #>> '{growth,resurrected}')::int = 20, '复活分桶错误';
  assert (result #>> '{growth,churned}')::int = 20, '流失分桶错误';
  assert (result #>> '{growth,quickRatio}')::numeric = 2, 'Quick Ratio 计算错误';
  assert (result #>> '{activity,sevenDays,total}')::int = 60, '近 7 日活跃分布总数错误';
  assert exists (
    select 1 from jsonb_array_elements(result #> '{activity,twentyEightDays,buckets}') b
    where b->>'key' = '1to3' and (b->>'total')::int = 80
  ), '近 28 日活跃分档错误';
  assert jsonb_array_length(result->'cohorts') > 0, '留存队列缺失';
  assert (result #>> '{firstValue,total}')::int = 40, '首次价值队列总数错误';
  assert exists (
    select 1 from jsonb_array_elements(result #> '{firstValue,buckets}') b
    where b->>'key' = '1to24h' and (b->>'total')::int = 20
  ), '首次价值分档错误';
  assert (result #> '{firstSources}' = 'null'::jsonb) is false, '首次来源分组被误隐藏';
  assert exists (
    select 1 from jsonb_array_elements(result -> 'firstSources') r
    where r->>'key' = 'search' and (r->>'total')::int = 60 and (r->>'completed')::int = 60
  ), '首次来源漏斗统计错误';
  assert exists (
    select 1 from jsonb_array_elements(result -> 'versions') r
    where r->>'key' = 'v0.51.5' and (r->>'total')::int = 60
  ), '版本分组统计错误';
  assert exists (
    select 1 from jsonb_array_elements(result -> 'featureUsage') r
    where r->>'key' = 'transpose' and (r->>'total')::int = 20
  ), '功能使用可见样本错误';
  assert exists (
    select 1 from jsonb_array_elements(result -> 'featureUsage') r
    where r->>'key' = 'loop' and (r->>'total')::int = 5
  ), '小样本功能使用应显示实际值';
  assert (result #>> '{practice,active}')::int = 40, '练习人数错误';
  assert (result #>> '{practice,sevenDays,total}')::int = 40, '练习天数分布总数错误';
  assert exists (
    select 1 from jsonb_array_elements(result #> '{practice,streaks,buckets}') b
    where b->>'key' = '2to3' and (b->>'total')::int = 20
  ), '连续练习天数分档错误';
  assert exists (
    select 1 from jsonb_array_elements(result #> '{practice,minutes,buckets}') b
    where b->>'key' = '5to15' and (b->>'total')::int = 40
  ), '练习时长分档错误';

  assert (
    select (product_analytics.build_report(day) #>> '{retention,total}')::int
      = (c->>'total')::int
      and (product_analytics.build_report(day) #>> '{retention,completed}')::int
      = (select (cell->>'active')::int from jsonb_array_elements(c->'cells') cell
         where (cell->>'offset')::int = 1)
    from jsonb_array_elements(result->'cohorts') c
    where (select cell->>'active' from jsonb_array_elements(c->'cells') cell where (cell->>'offset')::int = 1) is not null
    order by c->>'key' desc
    limit 1
  ), '次周留存率与自然周队列 W1 不一致';
  insert into product_analytics.reports (end_day, generated_at, payload)
  values (day, now(), product_analytics.build_report(day) || result);
end;
$$;

set local role anon;
do $$
declare
  report jsonb := public.get_public_product_analytics_report();
begin
  assert report->>'version' = '1', '公开快照版本错误';
  assert report->'growth' is not null, '公开快照缺少增长账本';
  assert report->'practice' is not null, '公开快照缺少练习深度';
  assert report->'cohorts' is not null, '公开快照缺少留存队列';
  assert jsonb_array_length(report->'history') >= 1, '公开快照缺少趋势历史';
  assert report->'history'->-1->>'endDate' = '2039-11-18', '趋势历史日期错误';
  begin
    perform 1 from product_analytics.events limit 1;
    raise exception '访客读到了产品事件明细';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

rollback;
