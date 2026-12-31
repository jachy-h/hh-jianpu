-- 在测试数据库执行。合成站点事件随事务回滚。
begin;

set local role anon;
do $$
declare
  browser_id uuid := '0f16de8b-84c7-4e8d-9a4c-3dd0a7d3c6b2';
  visit_id uuid := gen_random_uuid();
  stamp bigint := floor(extract(epoch from now()) * 1000)::bigint;
  event_id uuid := gen_random_uuid();
begin
  perform public.record_site_usage_events(browser_id, jsonb_build_array(
    jsonb_build_object(
      'id', event_id, 'at', stamp, 'visit', visit_id, 'kind', 'visit', 'page', 'home',
      'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
      'screen', 'gt1024', 'language', 'zh', 'utm_source', 'newsletter'
    ),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 1000, 'visit', visit_id, 'kind', 'pageview', 'page', 'home'),
    jsonb_build_object('id', gen_random_uuid(), 'at', stamp + 5000, 'visit', visit_id, 'kind', 'leave', 'page', 'home'),
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp + 2000, 'visit', visit_id, 'kind', 'vital',
      'page', 'home', 'device', 'desktop', 'metric', 'LCP', 'value', 1200
    ),
    jsonb_build_object(
      'id', gen_random_uuid(), 'at', stamp, 'visit', visit_id, 'kind', 'visit', 'page', 'home',
      'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
      'screen', 'gt1024', 'language', 'zh', 'extra', 'rejected'
    )
  ));
  -- 重试同一批事件保持幂等。
  perform public.record_site_usage_events(browser_id, jsonb_build_array(
    jsonb_build_object(
      'id', event_id, 'at', stamp, 'visit', visit_id, 'kind', 'visit', 'page', 'home',
      'source', 'search', 'browser', 'chrome', 'os', 'macos', 'device', 'desktop',
      'screen', 'gt1024', 'language', 'zh', 'utm_source', 'newsletter'
    )
  ));

  assert public.get_public_site_usage_insights()->>'version' = '1', '公开站点洞察版本错误';
  assert public.get_public_site_usage_insights() #> '{summary,pageviews}' = '1'::jsonb, '浏览量计算错误';
  assert public.get_public_site_usage_insights() #> '{summary,visits}' = '1'::jsonb, '访问次数计算错误';
  assert jsonb_typeof(public.get_public_site_usage_insights() #> '{summary,pages}') = 'array', '小样本页面细分不应整表隐藏';
  assert public.get_public_site_usage_insights() #> '{summary,pages}' = '[{"key":"home","total":1}]'::jsonb, '小样本页面细分行内容错误';
  assert public.get_public_site_usage_insights() #> '{summary,sources}' = '[{"key":"search","total":1}]'::jsonb, '小样本来源细分行内容错误';
  assert public.get_public_site_usage_insights() #> '{summary,os}' = '[{"key":"macos","total":1}]'::jsonb, '小样本系统细分行内容错误';
  assert public.get_public_site_usage_insights() #> '{summary,browsers}' = '[{"key":"chrome","total":1}]'::jsonb, '小样本浏览器细分行内容错误';
  assert public.get_public_site_usage_insights() #> '{summary,utmMediums}' = '[]'::jsonb, '空分组应为空数组';
  assert public.get_public_site_usage_insights() #> '{summary,shortfalls}' = '{}'::jsonb, '站点分组不应再返回样本缺口';
  assert public.get_public_site_usage_insights() #> '{vitals,LCP,samples}' = '1'::jsonb, 'Web Vitals 样本数错误';
  assert public.get_public_site_usage_insights() #> '{vitals,LCP,p75}' = '1200'::jsonb, '小样本 Web Vitals 应显示实际 p75';
  assert not has_table_privilege('anon', 'public.site_usage_events', 'SELECT'), '访客可直接读取站点明细';
  assert not has_table_privilege('anon', 'public.site_usage_vitals', 'SELECT'), '访客可直接读取 Web Vitals';
end;
$$;
reset role;

do $$
declare
  browser_id uuid := '0f16de8b-84c7-4e8d-9a4c-3dd0a7d3c6b2';
  visit_id uuid := (select visit_id from public.site_usage_events where kind = 'visit' limit 1);
  hash text := public.site_usage_browser_hash(browser_id);
  now_at timestamptz := now() - interval '5 minutes';
begin
  assert (select count(*) from public.site_usage_events where id_hash = hash and kind = 'visit') = 1, '访问事件去重错误';
  assert (select count(*) from public.site_usage_vitals where id_hash = hash) = 1, 'Web Vitals 写入错误';

  -- 注入 20 个完整访问，验证阈值达到后细分与 p75 可见。
  for i in 1..20 loop
    declare
      subject text := encode(extensions.digest(convert_to('site-test-' || i::text, 'UTF8'), 'sha256'), 'hex');
      visit uuid := gen_random_uuid();
      started timestamptz := now_at + (i || ' seconds')::interval;
    begin
      insert into public.site_usage_events (
        id_hash, id, visit_id, happened_at, received_at, kind, page, source, browser, os, device, screen,
        language, utm_source, utm_medium, utm_campaign
      ) values (
        subject, gen_random_uuid(), visit, started, now(), 'visit', 'home', 'search', 'chrome', 'macos',
        'desktop', 'gt1024', 'zh', 'newsletter', 'email', 'launch'
      );
      insert into public.site_usage_events (id_hash, id, visit_id, happened_at, received_at, kind, page)
      values
        (subject, gen_random_uuid(), visit, started + interval '1 second', now(), 'pageview', 'home'),
        (subject, gen_random_uuid(), visit, started + interval '2 seconds', now(), 'pageview', 'editor'),
        (subject, gen_random_uuid(), visit, started + interval '3 seconds', now(), 'leave', 'editor');
      insert into public.site_usage_vitals (id_hash, id, visit_id, occurred_at, received_at, page, device, metric, value)
      values (subject, gen_random_uuid(), visit, started, now(), 'home', 'desktop', 'LCP', 1000 + i);
    end;
  end loop;
end;
$$;

set local role anon;
do $$
declare
  report jsonb := public.get_public_site_usage_insights();
begin
  assert report #>> '{summary,visits}' = '21', '阈值后访问次数错误';
  assert report #>> '{summary,pageviews}' = '41', '阈值后浏览量错误';
  assert report #> '{summary,bounceRate}' = '{"visits":21,"bounces":1}'::jsonb, '跳出率分母或分子错误';
  assert report #> '{summary,pages}' is not null and jsonb_array_length(report #> '{summary,pages}') = 2, '页面细分未显示';
  assert report #> '{summary,shortfalls}' = '{}'::jsonb, '站点分组不应再返回样本缺口';
  assert report #> '{summary,sources}' is not null, '来源细分未显示';
  assert report #> '{summary,utmSources}' is not null, 'UTM 来源细分未显示';
  assert report #> '{summary,devices}' is not null, '设备细分未显示';
  assert report #>> '{vitals,LCP,samples}' = '21', 'Web Vitals 聚合样本错误';
  assert (report #>> '{vitals,LCP,p75}')::numeric >= 1000, 'Web Vitals p75 未计算';
  assert jsonb_array_length(report->'days') = 7, '每日趋势天数错误';
end;
$$;
reset role;

rollback;
