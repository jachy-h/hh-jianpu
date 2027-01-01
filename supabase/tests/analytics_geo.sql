-- 在测试数据库执行。合成站点与产品事件随事务回滚。
begin;

set local role anon;
do $$
declare
  browser_id uuid := '2e99f0a3-6d5c-4c2b-9f0e-1a2b3c4d5e6f';
  visit_id uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
  base jsonb;
begin
  base := jsonb_build_object(
    'at', stamp, 'visit', visit_id, 'kind', 'visit', 'page', 'home',
    'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
    'screen', 'gt1024', 'language', 'zh'
  );
  perform public.record_site_usage_events(browser_id, jsonb_build_array(
    base || jsonb_build_object('id', gen_random_uuid(), 'country_code', 'CN', 'region', '测试省', 'city', '测试市'),
    base || jsonb_build_object('id', gen_random_uuid(), 'country_code', 'cn'),
    base || jsonb_build_object('id', gen_random_uuid(), 'country_code', 'US', 'region', E'New\nYork'),
    base || jsonb_build_object('id', gen_random_uuid(), 'country_code', 'US', 'city', repeat('x', 65)),
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp + 1000, 'visit', visit_id, 'kind', 'pageview', 'page', 'home',
      'country_code', 'CN'
    )
  ));

  assert coalesce((
    select sum((item->>'total')::int)
    from jsonb_array_elements(public.get_public_site_usage_insights() #> '{summary,countries}') item
    where item->>'key' = 'CN'
  ), 0) >= 1, '站点国家/地区分组错误';
  assert coalesce((
    select sum((item->>'total')::int)
    from jsonb_array_elements(public.get_public_site_usage_insights() #> '{summary,regions}') item
    where item->>'key' = '测试省'
  ), 0) = 1, '站点省/州分组错误';
  assert coalesce((
    select sum((item->>'total')::int)
    from jsonb_array_elements(public.get_public_site_usage_insights() #> '{summary,cities}') item
    where item->>'key' = '测试市'
  ), 0) = 1, '站点城市分组错误';
end;
$$;
reset role;

do $$
declare
  browser_hash text := public.site_usage_browser_hash('2e99f0a3-6d5c-4c2b-9f0e-1a2b3c4d5e6f');
begin
  assert (select count(*) from public.site_usage_events where id_hash = browser_hash) = 1,
    '站点非法地理字段或非 visit 事件未被拒绝';
  begin
    insert into public.site_usage_events (
      id_hash, id, visit_id, happened_at, received_at, kind, page, country_code
    ) values (
      browser_hash, gen_random_uuid(), gen_random_uuid(), now(), now(), 'visit', 'home', 'cn'
    );
    raise exception '站点地理约束未生效';
  exception when check_violation then null;
  end;
end;
$$;

set local role anon;
do $$
declare
  browser_id uuid := '2e99f0a3-6d5c-4c2b-9f0e-1a2b3c4d5e70';
  visit_id uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
  base jsonb;
begin
  base := jsonb_build_object(
    'at', stamp, 'visit', visit_id, 'kind', 'visit',
    'entry', 'home', 'source', 'direct', 'device', 'mobile'
  );
  perform public.record_product_analytics(browser_id, jsonb_build_array(
    base || jsonb_build_object('id', gen_random_uuid(), 'country_code', 'CN', 'region', '测试省', 'city', '测试市'),
    base || jsonb_build_object('id', gen_random_uuid(), 'country_code', 'cn'),
    base || jsonb_build_object('id', gen_random_uuid(), 'country_code', 'US', 'city', repeat('x', 65)),
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'tool', 'phase', 'seen',
      'country_code', 'CN'
    )
  ));
end;
$$;
reset role;

do $$
declare
  browser_key bytea := product_analytics.browser_key('2e99f0a3-6d5c-4c2b-9f0e-1a2b3c4d5e70');
  report jsonb := product_analytics.ops_insights((now() at time zone 'Asia/Shanghai')::date);
begin
  assert (select count(*) from product_analytics.events where browser = browser_key) = 1,
    '产品非法地理字段或非 visit 事件未被拒绝';
  assert (select country_code from product_analytics.events where browser = browser_key) = 'CN',
    '产品访问地理字段未写入';
  assert (select region from product_analytics.events where browser = browser_key) = '测试省',
    '产品访问省/州未写入';
  assert (select city from product_analytics.events where browser = browser_key) = '测试市',
    '产品访问城市未写入';
  assert exists (
    select 1 from jsonb_array_elements(report -> 'geoCountries') item
    where item->>'key' = 'CN' and (item->>'total')::int >= 1
  ), '产品国家/地区分组缺失';
  assert exists (
    select 1 from jsonb_array_elements(report -> 'geoRegions') item
    where item->>'key' = '测试省' and (item->>'total')::int >= 1
  ), '产品省/州分组缺失';
  assert exists (
    select 1 from jsonb_array_elements(report -> 'geoCities') item
    where item->>'key' = '测试市' and (item->>'total')::int >= 1
  ), '产品城市分组缺失';
  begin
    insert into product_analytics.events (
      browser, id, happened_at, received_at, visit, kind, phase, country_code
    ) values (
      browser_key, gen_random_uuid(), now(), now(), gen_random_uuid(), 'visit', 'seen', 'cn'
    );
    raise exception '产品地理约束未生效';
  exception when check_violation then null;
  end;
end;
$$;

rollback;
