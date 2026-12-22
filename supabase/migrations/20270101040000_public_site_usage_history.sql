begin;

-- ============================================================
-- 公开只读站点使用每日统计（当前汇总 + 每日历史）
--
-- 仅返回按北京时间聚合的累计计数，不返回浏览器哈希、行级日期或明细。
-- 底表 site_usage_browsers 与仅服务端可读的 site_usage_summary 视图保持不开放。
-- ============================================================

create or replace function public.get_public_site_usage_history()
returns table (
  as_of_date date,
  enabled_date date,
  visited_browsers bigint,
  used_browsers bigint,
  used_today bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with today_cn as (
    select (now() at time zone 'Asia/Shanghai')::date as day
  ),
  bounds as (
    select min(first_visit_date) as enabled_date
      from public.site_usage_browsers
  ),
  days as (
    select generate_series(
      coalesce((select enabled_date from bounds), (select day from today_cn))::timestamp,
      (select day from today_cn)::timestamp,
      interval '1 day'
    )::date as as_of_date
  )
  select
    d.as_of_date,
    (select enabled_date from bounds) as enabled_date,
    count(s.id_hash) filter (where s.first_visit_date <= d.as_of_date)::bigint as visited_browsers,
    count(s.id_hash) filter (
      where s.first_use_date is not null and s.first_use_date <= d.as_of_date
    )::bigint as used_browsers,
    count(s.id_hash) filter (where s.first_use_date = d.as_of_date)::bigint as used_today
  from days d
  left join public.site_usage_browsers s
    on s.first_visit_date <= d.as_of_date
  group by d.as_of_date
  order by d.as_of_date;
$$;

revoke all on function public.get_public_site_usage_history()
  from public, anon, authenticated;
grant execute on function public.get_public_site_usage_history()
  to anon, authenticated;

commit;
