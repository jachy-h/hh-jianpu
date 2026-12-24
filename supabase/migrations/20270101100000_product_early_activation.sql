begin;

-- ============================================================
-- 产品统计早期观察值：采集未满 7 天时，为「7 日首次使用率」提供实时初步值
--
-- latest_report 在最新结算快照上追加 earlyActivation；满 7 天之前前端可先展示，
-- 满 7 天后仍以完整结算队列的 activation 为准。不改变其他字段和权限。
-- ============================================================

create or replace function product_analytics.early_activation() returns jsonb
language sql stable set search_path = '' as $$
  with today as (
    select (now() at time zone 'Asia/Shanghai')::date as day
  ), observed as (
    select
      (first_at at time zone 'Asia/Shanghai')::date as first_day,
      (first_use at time zone 'Asia/Shanghai')::date as use_day
    from product_analytics.browsers
  ), cohort as (
    select use_day, first_day
    from observed cross join today
    where first_day <= today.day
  )
  select jsonb_build_object(
    'total', count(*),
    'completed', count(*) filter (where use_day between first_day and first_day + 6)
  )
  from cohort
$$;

revoke all on function product_analytics.early_activation() from public, anon, authenticated;

create or replace function product_analytics.latest_report() returns jsonb
language sql stable set search_path = '' as $$
  select current_report.payload || jsonb_build_object(
    'generatedAt', current_report.generated_at,
    'earlyActivation', product_analytics.early_activation(),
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
