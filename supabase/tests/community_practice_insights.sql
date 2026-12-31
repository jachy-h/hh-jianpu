-- 社区练习账号与供给洞察回归。合成数据随事务回滚。
begin;

do $$
declare
  today date := (now() at time zone 'UTC')::date;
  current_week date := date_trunc('week', today::timestamp)::date;
  last_week date := current_week - 7;
  cohort_week date := current_week - 14;
  old_week date := current_week - 42;
  uid uuid;
  device_id uuid;
  i integer;
begin
  for i in 1..40 loop
    uid := gen_random_uuid();
    device_id := gen_random_uuid();
    insert into auth.users (id, email, raw_app_meta_data)
    values (uid, 'insight-' || i || '@example.invalid', '{}'::jsonb);
    insert into public.community_practice_shares (user_id) values (uid);
    insert into public.community_practice_devices (user_id, device_id) values (uid, device_id);
    -- 两周前首次练习，形成 40 人队列。
    insert into public.community_practice_daily (user_id, device_id, practice_date, practice_count, duration_seconds)
    values (uid, device_id, cohort_week + 1, 1, 300);
    -- 上周：1–20 练 1 天，21–40 连续练 2 天。
    insert into public.community_practice_daily (user_id, device_id, practice_date, practice_count, duration_seconds)
    values (uid, device_id, last_week + 2, 2, 600);
    if i > 20 then
      insert into public.community_practice_daily (user_id, device_id, practice_date, practice_count, duration_seconds)
      values (uid, device_id, last_week + 3, 1, 240);
    end if;
    -- 本周复练。
    insert into public.community_practice_daily (user_id, device_id, practice_date, practice_count, duration_seconds)
    values (uid, device_id, today, 1, 180);
  end loop;

  -- 一个只在三周前练习过的账号，形成应被隐藏的小样本周/队列。
  uid := gen_random_uuid();
  device_id := gen_random_uuid();
  insert into auth.users (id, email, raw_app_meta_data)
  values (uid, 'insight-old@example.invalid', '{}'::jsonb);
  insert into public.community_practice_shares (user_id) values (uid);
  insert into public.community_practice_devices (user_id, device_id) values (uid, device_id);
  insert into public.community_practice_daily (user_id, device_id, practice_date, practice_count, duration_seconds)
  values (uid, device_id, old_week + 1, 1, 60);

  -- 20 首公开曲谱，均由本周首次发布的创作者发布，其中 20 首本周被练习。
  for i in 1..20 loop
    uid := gen_random_uuid();
    insert into auth.users (id, email, raw_app_meta_data)
    values (uid, 'creator-' || i || '@example.invalid', '{}'::jsonb);
    insert into public.community_scores (owner_id, title, source, version, request_id, created_at, updated_at)
    values (uid, '曲谱 ' || i, '1 2 3', 1, gen_random_uuid(),
      (current_week + time '10:00') at time zone 'UTC', (current_week + time '10:00') at time zone 'UTC');
  end loop;

  insert into public.community_practice_events (id, user_id, practice_date, practiced_at, duration_seconds, score_id)
  select 'evt-' || s.rn::text, share.user_id,
    today, (current_week + time '12:00') at time zone 'UTC', 180, s.id
  from (select id, row_number() over (order by id) rn from public.community_scores) s
  join lateral (
    select sh.user_id from public.community_practice_shares sh order by sh.user_id limit 1 offset (s.rn - 1)
  ) share on true
  where s.rn <= 20
  on conflict (id) do nothing;
end;
$$;

set local role anon;
do $$
declare
  today date := (now() at time zone 'UTC')::date;
  current_week text := date_trunc('week', today::timestamp)::date::text;
  last_week text := (date_trunc('week', today::timestamp)::date - 7)::text;
  cohort_week text := (date_trunc('week', today::timestamp)::date - 14)::text;
  old_week text := (date_trunc('week', today::timestamp)::date - 42)::text;
  report jsonb := public.get_public_community_practice_insights();
  week jsonb;
  cohort jsonb;
  supply jsonb;
begin
  assert report->>'version' = '1', '社区洞察版本错误';
  assert jsonb_typeof(report->'weeks') = 'array' and jsonb_array_length(report->'weeks') = 12, '周列表长度错误';

  select value into week from jsonb_array_elements(report->'weeks') where value->>'key' = current_week;
  assert (week #>> '{activeAccounts}')::int = 40, '本周活跃练习账号去重错误';
  assert (week #>> '{newAccounts}')::int = 0, '本周新增账号错误';
  assert (week #>> '{returningAccounts}')::int = 40, '本周回访账号错误';
  assert (week #>> '{practiceDays}')::int = 1, '本周练习天数错误';

  select value into week from jsonb_array_elements(report->'weeks') where value->>'key' = last_week;
  assert (week #>> '{activeAccounts}')::int = 40, '上周活跃账号错误';

  select value into week from jsonb_array_elements(report->'weeks') where value->>'key' = old_week;
  assert (week #>> '{activeAccounts}')::int = 1, '小样本周应显示实际值';
  assert (week #>> '{newAccounts}')::int = 1, '小样本周新增账号应显示实际值';

  select value into cohort from jsonb_array_elements(report->'cohorts') where value->>'key' = cohort_week;
  assert (cohort #>> '{total}')::int = 40, '练习留存队列人数错误';
  assert exists (
    select 1 from jsonb_array_elements(cohort->'cells') c
    where (c->>'offset')::int = 1 and (c->>'active')::int = 40
  ), '练习第 1 周留存错误';
  select value into cohort from jsonb_array_elements(report->'cohorts') where value->>'key' = old_week;
  assert (cohort #>> '{total}')::int = 1, '小样本练习队列应显示实际人数';
  assert jsonb_array_length(cohort->'cells') = 8, '小样本练习队列缺少单元格';

  assert (report #>> '{activity,sevenDays,total}')::int = 40, '上周练习天数分布总数错误';
  assert exists (
    select 1 from jsonb_array_elements(report #> '{activity,sevenDays,buckets}') b
    where b->>'key' = '1' and (b->>'total')::int = 20
  ), '练习 1 天分档错误';
  assert exists (
    select 1 from jsonb_array_elements(report #> '{activity,sevenDays,buckets}') b
    where b->>'key' = '2' and (b->>'total')::int = 20
  ), '练习 2 天分档错误';
  assert (report #>> '{activity,streaks,total}')::int = 40, '连续练习分布总数错误';
  assert exists (
    select 1 from jsonb_array_elements(report #> '{activity,streaks,buckets}') b
    where b->>'key' = '2to3' and (b->>'total')::int = 20
  ), '连续练习 2–3 天分档错误';

  select value into supply from jsonb_array_elements(report #> '{supply,weeks}') where value->>'key' = current_week;
  assert (supply #>> '{newScores}')::int = 20, '周新增曲谱错误';
  assert (supply #>> '{activeCreators}')::int = 20, '周活跃创作者错误';
  assert (supply #>> '{newCreators}')::int = 20, '周新增创作者错误';
  assert (supply #>> '{practicedScores}')::int = 20, '周被练习曲谱错误';
  assert (supply #>> '{totalScores}')::int = 20, '公开曲谱总数错误';

  select value into cohort from jsonb_array_elements(report #> '{supply,creatorCohorts}') where value->>'key' = current_week;
  assert (cohort #>> '{total}')::int = 20, '创作者队列人数错误';
  assert jsonb_array_length(cohort->'cells') = 8, '创作者队列观察期错误';
  assert (cohort #>> '{cells,0,active}') is null, '未到期创作者单元格不应有数值';

  assert not has_table_privilege('anon', 'public.community_practice_daily', 'SELECT'), '访客可直接读取社区练习明细';
  assert not has_table_privilege('anon', 'public.community_scores', 'SELECT'), '访客可直接读取社区曲谱底表';
end;
$$;
reset role;

rollback;
