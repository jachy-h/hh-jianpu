-- 在测试数据库执行。合成浏览器、账号和快照随事务回滚。
begin;

set local role anon;
do $$
declare
  browser_id uuid := '5be4046d-ad6f-4bd9-805c-d45b79890d02';
  visit_id uuid := gen_random_uuid();
  attempt_id uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
  event jsonb := jsonb_build_object('id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'visit',
    'entry', 'score', 'source', 'direct', 'device', 'mobile');
  start_event jsonb := jsonb_build_object('id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'play',
    'phase', 'start', 'attempt', attempt_id);
begin
  perform public.record_product_analytics(browser_id, jsonb_build_array(
    event, event || jsonb_build_object('id', gen_random_uuid()), start_event,
    start_event || jsonb_build_object('id', gen_random_uuid(), 'phase', 'success'),
    event || jsonb_build_object('id', gen_random_uuid(), 'scoreText', 'not an allowed field'),
    event || jsonb_build_object('id', gen_random_uuid(), 'at', stamp - 49 * 3600 * 1000)
  ));
  begin
    perform public.get_product_analytics_report();
    raise exception '匿名角色读到了维护者看板';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role anon;
do $$
declare
  public_report jsonb;
begin
  public_report := public.get_public_product_analytics_report();
  assert public_report is null or public_report->>'version' = '1', '匿名角色没有读到公开快照';
end;
$$;
reset role;

do $$
declare
  browser_key bytea := product_analytics.browser_key('5be4046d-ad6f-4bd9-805c-d45b79890d02');
begin
  assert (select count(*) from product_analytics.events where browser = browser_key) = 3, '事件白名单、补报窗口或去重错误';
  assert (select first_feature from product_analytics.browsers where id = browser_key) = 'play', '首用任务错误';
end;
$$;

set local role anon;
select public.revoke_product_analytics('5be4046d-ad6f-4bd9-805c-d45b79890d02');
select public.record_product_analytics('5be4046d-ad6f-4bd9-805c-d45b79890d02', jsonb_build_array(
  jsonb_build_object('id', gen_random_uuid(), 'at', floor(extract(epoch from now()) * 1000)::bigint,
    'visit', gen_random_uuid(), 'kind', 'visit', 'entry', 'home', 'source', 'direct', 'device', 'mobile')
));
reset role;

do $$
declare
  today_cn date := (now() at time zone 'Asia/Shanghai')::date;
  used_at timestamptz := now();
  unused_at timestamptz := now() - interval '1 day';
  used_key bytea := product_analytics.browser_key(gen_random_uuid());
  unused_key bytea := product_analytics.browser_key(gen_random_uuid());
  early jsonb;
begin
  assert today_cn is not null, '当前北京日期计算失败';
  insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
  values
    (used_key, used_at, used_at, 'play', used_at),
    (unused_key, unused_at, null, null, used_at);
  early := product_analytics.early_activation();
  assert (early #>> '{total}')::integer = 2, '早期观察分母错误';
  assert (early #>> '{completed}')::integer = 1, '早期观察分子错误';
  delete from product_analytics.browsers where id in (used_key, unused_key);
end;
$$;

do $$
declare
  used_key bytea := product_analytics.browser_key(gen_random_uuid());
  exported_key bytea := product_analytics.browser_key(gen_random_uuid());
  visited_key bytea := product_analytics.browser_key(gen_random_uuid());
  old_key bytea := product_analytics.browser_key(gen_random_uuid());
  visit_id uuid := gen_random_uuid();
  attempt_id uuid := gen_random_uuid();
  recent_at timestamptz := now() - interval '1 day';
  old_at timestamptz := now() - interval '8 days';
  early jsonb;
begin
  insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
  values
    (used_key, recent_at, recent_at, 'play', recent_at),
    (exported_key, recent_at, recent_at, 'export', recent_at),
    (visited_key, recent_at, null, null, recent_at),
    (old_key, old_at, old_at, 'play', old_at);
  insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt, format)
  values
    (used_key, gen_random_uuid(), recent_at, recent_at, visit_id, 'play', 'success', attempt_id, null),
    (exported_key, gen_random_uuid(), recent_at, recent_at, visit_id, 'export', 'success', attempt_id, 'png'),
    (visited_key, gen_random_uuid(), recent_at, recent_at, visit_id, 'visit', 'seen', null, null),
    (old_key, gen_random_uuid(), old_at, old_at, visit_id, 'play', 'success', attempt_id, null);
  early := product_analytics.early_active();
  assert (early #>> '{current}')::integer = 2, '早期近 7 日有效使用访客统计错误';
  delete from product_analytics.events where browser in (used_key, exported_key, visited_key, old_key);
  delete from product_analytics.browsers where id in (used_key, exported_key, visited_key, old_key);
end;
$$;

do $$
declare
  browser_key bytea := product_analytics.browser_key('5be4046d-ad6f-4bd9-805c-d45b79890d02');
  day constant date := '2039-11-18';
  base_at timestamptz := (day - 14 + time '17:00') at time zone 'Asia/Shanghai';
  now_at timestamptz := (day - 6 + time '23:58') at time zone 'Asia/Shanghai';
  result jsonb;
begin
  assert not exists (select 1 from product_analytics.events where browser = browser_key), '撤回后事件仍存在';
  assert not exists (select 1 from product_analytics.browsers where id = browser_key), '撤回后迟到批次重建了浏览器';
  assert not has_schema_privilege('authenticated', 'product_analytics', 'USAGE'), '登录角色可访问私有底表';
  assert not has_function_privilege('authenticated', 'public.record_product_analytics(uuid,jsonb)', 'EXECUTE'), '采集不应使用账号身份';

  -- 20 次完整尝试和 1 次缺结果来自 20 个浏览器。第一位浏览器的第二次尝试跨日。
  for i in 1..20 loop
    declare
      subject bytea := product_analytics.browser_key(gen_random_uuid());
      visit_id uuid := gen_random_uuid();
      attempt_id uuid := gen_random_uuid();
    begin
      insert into product_analytics.browsers (id, first_at, first_use, first_feature, last_at)
      values (subject, base_at, base_at, 'play', now_at);
      insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, entry, source, device)
      values (subject, gen_random_uuid(), now_at, now_at, visit_id, 'visit', 'seen', 'score', 'search', case when i = 1 then 'mobile' else 'desktop' end);
      insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt)
      values (subject, gen_random_uuid(), now_at, now_at, visit_id, 'play', 'start', attempt_id),
        (subject, gen_random_uuid(), now_at + interval '4 minutes', now_at, visit_id, 'play', 'success', attempt_id);
      if i = 1 then
        insert into product_analytics.events (browser, id, happened_at, received_at, visit, kind, phase, attempt)
        values (subject, gen_random_uuid(), now_at + interval '1 day', now_at, visit_id, 'play', 'start', gen_random_uuid());
      end if;
    end;
  end loop;

  result := product_analytics.build_report(day);
  assert (result #>> '{active,current}')::integer = 20, '跨日按浏览器去重失败';
  assert (result #>> '{active,returning}')::integer = 20, '回访计算错误';
  assert (result #>> '{retention,completed}')::integer = 20, '第 2 周回用计算错误';
  assert (result #>> '{tasks,0,total}')::integer = 21, '尝试计算错误';
  assert (result #>> '{tasks,0,missing}')::integer = 1, '未收到终态的尝试漏计';
  assert (result #>> '{acquisition,source,0,completed}')::integer = 20, '同次到访承接错误';
  assert jsonb_array_length(result #> '{acquisition,device}') = 2, '设备分组应显示全部实际行';
  assert result #> '{acquisition,device}' @> '[{"key":"mobile","total":1}]'::jsonb, '设备分组应显示小样本实际值';
  assert result #> '{shortfalls}' = '{}'::jsonb, '移除阈值后不应返回样本缺口';

  result := product_analytics.build_report(day - 4);
  assert (result #>> '{activation,total}')::integer = 20, '首用分母批次错误';
  assert (result #>> '{activation,completed}')::integer = 20, '首用成功分子错误';

  insert into product_analytics.reports (end_day, generated_at, payload)
  values (day - 7, now_at, product_analytics.build_report(day - 7)),
    (day, now_at, product_analytics.build_report(day));
end;
$$;

set local role anon;
do $$
declare
  report jsonb := public.get_public_product_analytics_report();
begin
  assert report->>'version' = '1', '公开快照版本错误';
  assert report->>'endDate' = '2039-11-18', '公开快照不是最新结算日期';
  assert report->>'generatedAt' is not null, '公开快照缺少聚合时间';
  assert report->'previous' is not null, '公开快照缺少上一周期对比';
  assert jsonb_array_length(report #> '{acquisition,device}') = 2, '公开快照应显示全部设备分组';
  assert report #> '{shortfalls}' = '{}'::jsonb, '公开快照不应再返回样本缺口';
  assert report ? 'earlyActivation' and (report #>> '{earlyActivation,total}')::integer >= 0, '公开快照缺少早期观察值';
  assert report ? 'earlyActive' and (report #>> '{earlyActive,current}')::integer >= 0, '公开快照缺少早期近 7 日有效使用访客';
  assert report #>> '{active,current}' = '20', '公开快照有效使用人数错误';
  assert not has_schema_privilege('anon', 'product_analytics', 'USAGE'), '访客可访问私有 schema';
  begin
    perform 1 from product_analytics.reports;
    raise exception '访客可直接读取私有快照表';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

insert into auth.users (id, email, raw_app_meta_data)
values ('08bc1193-4503-47ae-8e5e-c691dc10c075', 'analytics-test@example.invalid', '{}'::jsonb);
insert into product_analytics.maintainers (user_id) values ('08bc1193-4503-47ae-8e5e-c691dc10c075');

set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub', '7aaa5849-e104-43a4-94ed-91b17bf5f8d0', true);
  assert public.get_public_product_analytics_report()->>'version' = '1', '普通登录角色没有读到公开快照';
  begin
    perform public.get_product_analytics_report();
    raise exception '普通登录角色读到了维护者看板';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', '08bc1193-4503-47ae-8e5e-c691dc10c075', true);
  assert public.get_product_analytics_report()->>'version' = '1', '维护者没有读到快照';
  assert public.get_public_product_analytics_report() = public.get_product_analytics_report(), '公开与维护者快照不一致';
end;
$$;

rollback;
