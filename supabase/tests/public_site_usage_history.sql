-- Run after all migrations in a test project. All fixtures are rolled back.
begin;

-- 测试角色直接读取底表与汇总视图被拒绝，只能调用公开只读聚合 RPC。
delete from public.site_usage_browsers;

do $$
declare
  today_cn date := (now() at time zone 'Asia/Shanghai')::date;
  day0 date := today_cn - 2;
  day1 date := today_cn - 1;
  day2 date := today_cn;
begin
  insert into public.site_usage_browsers (id_hash, first_visit_date, first_use_date) values
    (repeat('a', 64), day0, day1),
    (repeat('b', 64), day0, day0),
    (repeat('c', 64), day1, null),
    (repeat('d', 64), day2, day2);
end;
$$;

set local role anon;

do $$
declare
  today_cn date := (now() at time zone 'Asia/Shanghai')::date;
  day0 date := today_cn - 2;
  day1 date := today_cn - 1;
  day2 date := today_cn;
  row record;
  row_count integer := 0;
begin
  for row in select * from public.get_public_site_usage_history() loop
    row_count := row_count + 1;
    if row.enabled_date is distinct from day0 then
      raise exception '统计起点不正确: %', row.enabled_date;
    end if;
    if row.as_of_date = day0 then
      if row.visited_browsers <> 2 or row.used_browsers <> 1 or row.used_today <> 1 then
        raise exception '首日统计不正确: %', row;
      end if;
    elsif row.as_of_date = day1 then
      if row.visited_browsers <> 3 or row.used_browsers <> 2 or row.used_today <> 1 then
        raise exception '次日统计不正确: %', row;
      end if;
    elsif row.as_of_date = day2 then
      if row.visited_browsers <> 4 or row.used_browsers <> 3 or row.used_today <> 1 then
        raise exception '今日统计不正确: %', row;
      end if;
    else
      raise exception '出现预期之外的日期: %', row.as_of_date;
    end if;
  end loop;
  if row_count <> 3 then
    raise exception '每日历史行数不正确: %', row_count;
  end if;

  begin
    perform 1 from public.site_usage_browsers limit 1;
    raise exception '匿名角色不应能直接读取 site_usage_browsers';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.site_usage_summary limit 1;
    raise exception '匿名角色不应能直接读取 site_usage_summary';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

-- 无记录时返回今日空统计行，统计起点允许为空。
delete from public.site_usage_browsers;
set local role authenticated;

do $$
declare
  today_cn date := (now() at time zone 'Asia/Shanghai')::date;
  row record;
  row_count integer := 0;
begin
  for row in select * from public.get_public_site_usage_history() loop
    row_count := row_count + 1;
    if row.as_of_date <> today_cn or row.enabled_date is not null
       or row.visited_browsers <> 0 or row.used_browsers <> 0 or row.used_today <> 0 then
      raise exception '无记录时应返回今日空统计行: %', row;
    end if;
  end loop;
  if row_count <> 1 then
    raise exception '无记录时应只有一行空统计: %', row_count;
  end if;
end;
$$;

rollback;
