begin;

-- ============================================================
-- 产品统计早期观察值：采集未满 7 天时，为「近 7 日有效使用访客」提供滚动早期值
--
-- latest_report 在最新结算快照上追加 earlyActive；采集未满 7 天之前前端可先展示，
-- 满 7 天后仍以完整结算快照的 active 为准。不改变其他字段和权限。
-- ============================================================

create or replace function product_analytics.early_active() returns jsonb
language sql stable set search_path = '' as $$
  with period as (
    select
      (((now() at time zone 'Asia/Shanghai')::date - 6)::timestamp at time zone 'Asia/Shanghai') as started,
      (((now() at time zone 'Asia/Shanghai')::date + 1)::timestamp at time zone 'Asia/Shanghai') as finished
  )
  select jsonb_build_object(
    'current', count(distinct e.browser)
  )
  from product_analytics.events e cross join period p
  where e.happened_at >= p.started and e.happened_at < p.finished
    and product_analytics.is_use(e.kind, e.phase, e.format)
$$;

revoke all on function product_analytics.early_active() from public, anon, authenticated;

create or replace function product_analytics.latest_report() returns jsonb
language sql stable set search_path = '' as $$
  select current_report.payload || jsonb_build_object(
    'generatedAt', current_report.generated_at,
    'earlyActivation', product_analytics.early_activation(),
    'earlyActive', product_analytics.early_active(),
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

notify pgrst, 'reload schema';
commit;
