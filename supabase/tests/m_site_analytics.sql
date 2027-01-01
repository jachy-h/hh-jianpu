-- M 站统计类别回归。合成事件随事务回滚。
begin;

set local role anon;
do $$
declare
  browser_id uuid := gen_random_uuid();
  visit_id uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
  attempt_id uuid := gen_random_uuid();
begin
  perform public.record_site_usage_events(browser_id, jsonb_build_array(
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'visit', 'page', 'm',
      'source', 'search', 'browser', 'chrome', 'os', 'ios', 'device', 'mobile',
      'screen', '360to430', 'language', 'zh', 'first_source', 'search', 'version', 'v0.52.4'
    ),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 1000, 'visit', visit_id, 'kind', 'pageview', 'page', 'm'),
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp + 2000, 'visit', visit_id, 'kind', 'vital',
      'page', 'm', 'device', 'mobile', 'metric', 'LCP', 'value', 1200
    )
  ));
  perform public.record_product_analytics(gen_random_uuid(), jsonb_build_array(
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'visit',
      'entry', 'm', 'source', 'search', 'device', 'mobile', 'first_source', 'search', 'version', 'v0.52.4'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 1000, 'visit', visit_id, 'kind', 'recognition',
      'phase', 'start', 'attempt', attempt_id),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 2000, 'visit', visit_id, 'kind', 'recognition',
      'phase', 'success', 'attempt', attempt_id, 'cache', 'warm', 'duration', '5to15')
  ));
  assert public.get_public_site_usage_insights() #> '{summary,pages}' @> '[{"key":"m","total":1}]'::jsonb, '站点页面类别 m 未计入洞察';
  assert (public.get_public_site_usage_insights() #>> '{summary,pageviews}')::int >= 1, 'M 站页面浏览数错误';
  assert (public.get_public_site_usage_insights() #>> '{vitals,LCP,samples}')::int >= 1, 'M 站 Web Vitals 样本数错误';
end;
$$;
reset role;

do $$
begin
  assert exists (
    select 1 from public.site_usage_events where page = 'm' and kind = 'visit'
  ), '站点页面类别 m 未写入';
  assert exists (
    select 1 from public.site_usage_vitals where page = 'm'
  ), '站点 Web Vitals 页面类别 m 未写入';
  assert exists (
    select 1 from product_analytics.events where entry = 'm' and kind = 'visit'
  ), '产品入口类别 m 未写入';
  assert exists (
    select 1 from product_analytics.events where kind = 'recognition' and phase = 'success' and cache = 'warm'
  ), 'M 站产品任务事件未写入';
end;
$$;

rollback;
