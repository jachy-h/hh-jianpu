begin;

-- 公开只读快照：与维护者接口共用同一个最新结算查询，只返回已按固定窗口和
-- 小样本阈值隐藏后的看板展示字段，不暴露原始事件、浏览器标识或维护者名单。
create function product_analytics.latest_report() returns jsonb
language sql stable set search_path = '' as $$
  select current_report.payload || jsonb_build_object(
    'generatedAt', current_report.generated_at,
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

create or replace function public.get_product_analytics_report() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from product_analytics.maintainers m where m.user_id = auth.uid()) then
    raise exception 'Maintainer access required' using errcode = '42501';
  end if;

  return product_analytics.latest_report();
end;
$$;

create function public.get_public_product_analytics_report() returns jsonb
language sql stable security definer set search_path = '' as $$
  select product_analytics.latest_report()
$$;

revoke all on function public.get_product_analytics_report() from public, anon, authenticated;
grant execute on function public.get_product_analytics_report() to authenticated;
revoke all on function public.get_public_product_analytics_report() from public, anon, authenticated;
grant execute on function public.get_public_product_analytics_report() to anon, authenticated;

notify pgrst, 'reload schema';
commit;
