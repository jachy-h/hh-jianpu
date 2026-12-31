-- 站点统计首访来源与版本维度回归。合成事件随事务回滚。
begin;

set local role anon;
do $$
declare
  browser_id uuid := gen_random_uuid();
  visit_id uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
begin
  perform public.record_site_usage_events(browser_id, jsonb_build_array(
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'visit', 'page', 'home',
      'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
      'screen', 'gt1024', 'language', 'zh', 'first_source', 'share', 'version', 'v0.51.5'
    ),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 1000, 'visit', visit_id, 'kind', 'pageview', 'page', 'home'),
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp + 2000, 'visit', visit_id, 'kind', 'visit', 'page', 'home',
      'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
      'screen', 'gt1024', 'language', 'zh', 'version', 'bad-version'
    ),
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp + 3000, 'visit', visit_id, 'kind', 'visit', 'page', 'home',
      'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
      'screen', 'gt1024', 'language', 'zh', 'first_source', 'unknown-source'
    )
  ));
  -- 再注入 19 个同源同版本访问，使分组达到 20 样本阈值。
  for i in 2..20 loop
    perform public.record_site_usage_events(gen_random_uuid(), jsonb_build_array(
      jsonb_build_object(
        'id', gen_random_uuid(), 'at', stamp + 10000 + i, 'visit', gen_random_uuid(), 'kind', 'visit',
        'page', 'home', 'source', 'share', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
        'screen', 'gt1024', 'language', 'zh', 'first_source', 'share', 'version', 'v0.51.5'
      )
    ));
  end loop;
end;
$$;
reset role;

do $$
begin
  -- 直接按事件内容核对写入结果。
  assert exists (
    select 1 from public.site_usage_events
    where kind = 'visit' and first_source = 'share' and version = 'v0.51.5'
  ), '首访来源或版本未保存';
  assert (
    select count(*) from public.site_usage_events
    where kind = 'visit' and (version = 'bad-version' or first_source = 'unknown-source')
  ) = 0, '非法站点维度未被拒绝';
  assert (
    select count(*) from public.site_usage_events where kind = 'pageview'
  ) >= 1, '页面浏览事件缺失';
end;
$$;

set local role anon;
do $$
declare
  report jsonb := public.get_public_site_usage_insights();
begin
  assert report #> '{summary,firstSources}' @> '[{"key":"share","total":20}]'::jsonb, '首访来源分组缺失';
  assert report #> '{summary,versions}' @> '[{"key":"v0.51.5","total":20}]'::jsonb, '版本分组缺失';
  assert report ? 'summary' and (report #> '{summary,sources}') is not null, '原有来源分组被破坏';
end;
$$;
reset role;

set local role anon;
do $$
declare
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
begin
  perform public.record_site_usage_events(gen_random_uuid(), jsonb_build_array(
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp, 'visit', gen_random_uuid(), 'kind', 'visit',
      'page', 'home', 'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
      'screen', 'gt1024', 'language', 'zh', 'first_source', 'search', 'version', 'v0.51.6'
    )
  ));
  assert public.get_public_site_usage_insights() #> '{summary,firstSources}' @> '[{"key":"search","total":1}]'::jsonb, '小样本首次来源应显示实际值';
  assert public.get_public_site_usage_insights() #> '{summary,versions}' @> '[{"key":"v0.51.6","total":1}]'::jsonb, '小样本版本分组应显示实际值';
end;
$$;
reset role;

rollback;
