-- Run after all migrations in a test project. All fixtures are rolled back.
begin;

insert into public.community_invites (code_hash) values (repeat('7', 64)), (repeat('8', 64));
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-000000000071', 'manage_test_one@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'manage_test_one', 'nickname', '管理测试一', 'invite_hash', repeat('7', 64)))),
  ('00000000-0000-4000-8000-000000000072', 'manage_test_two@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'manage_test_two', 'nickname', '管理测试二', 'invite_hash', repeat('8', 64))));

insert into public.community_scores (id, owner_id, title, source, request_id, updated_at, tags) values
  ('00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-000000000071',
    '管理测试 A', 'Q 1 2 3 4 |', gen_random_uuid(), timestamptz '2026-12-14 10:00:00+00', array['古风']),
  ('00000000-0000-4000-8000-0000000000a2', '00000000-0000-4000-8000-000000000071',
    '管理测试 B', 'Q 5 6 7 1 |', gen_random_uuid(), timestamptz '2026-12-14 11:00:00+00', array[]::text[]),
  ('00000000-0000-4000-8000-0000000000a3', '00000000-0000-4000-8000-000000000072',
    '管理测试 C', 'Q 1 1 1 1 |', gen_random_uuid(), timestamptz '2026-12-14 12:00:00+00', array['流行']);

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000071', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000071"}', true);

do $$
declare
  scores_count integer;
  first_title text;
  removed boolean;
  sharing jsonb;
  result jsonb;
  device_a uuid := '00000000-0000-4000-8000-0000000000b1';
  device_b uuid := '00000000-0000-4000-8000-0000000000b2';
  device_c uuid := '00000000-0000-4000-8000-0000000000b3';
begin
  select count(*) into scores_count from public.list_my_community_scores();
  assert scores_count = 2;
  select title into first_title from public.list_my_community_scores() limit 1;
  assert first_title = '管理测试 B';
  assert not exists (select 1 from public.list_my_community_scores() where title = '管理测试 C');
  assert exists (
    select 1 from public.list_my_community_scores()
    where id = '00000000-0000-4000-8000-0000000000a1'
      and title = '管理测试 A'
      and version = 1
      and short_id ~ '^c_[0-9a-z]{12,}$'
      and tags = array['古风']
      and source_hash ~ '^[0-9a-f]{64}$'
  );

  assert public.delete_community_score('00000000-0000-4000-8000-0000000000a3') = false;
  assert public.delete_community_score('00000000-0000-4000-8000-0000000000a2') = true;
  assert public.delete_community_score('00000000-0000-4000-8000-0000000000a2') = false;
  select count(*) into scores_count from public.list_my_community_scores();
  assert scores_count = 1;
  assert exists (select 1 from public.list_my_community_scores() where title = '管理测试 A');

  -- 社区统计默认开启；未显式设置时直接同步本设备汇总。
  sharing := public.get_community_practice_sharing();
  assert (sharing->>'enabled')::boolean = true;
  assert (sharing->>'practice_count')::bigint = 0;
  assert (sharing->>'practice_duration_seconds')::bigint = 0;
  assert (sharing->>'active_days')::bigint = 0;
  assert sharing->>'last_practiced_at' is null;

  result := public.sync_community_practice_stats(
    device_a,
    timestamptz '2026-12-14 10:00:00+00',
    '[{"date":"2026-12-14","practice_count":2,"duration_seconds":120}]'::jsonb
  );
  assert (result->>'enabled')::boolean = true;
  assert (result->>'practice_count')::bigint = 2;
  assert (result->>'practice_duration_seconds')::bigint = 120;

  result := public.set_community_practice_sharing(
    true,
    device_a,
    timestamptz '2026-12-14 10:00:00+00',
    '[
      {"date":"2026-12-13","practice_count":2,"duration_seconds":120},
      {"date":"2026-12-14","practice_count":1,"duration_seconds":60}
    ]'::jsonb
  );
  assert (result->>'enabled')::boolean = true;
  assert (result->>'practice_count')::bigint = 3;
  assert (result->>'practice_duration_seconds')::bigint = 180;
  assert (result->>'active_days')::bigint = 2;
  assert (result->>'last_practiced_at')::timestamptz = timestamptz '2026-12-14 10:00:00+00';

  result := public.sync_community_practice_stats(
    device_b,
    timestamptz '2026-12-15 12:00:00+00',
    '[
      {"date":"2026-12-14","practice_count":2,"duration_seconds":240},
      {"date":"2026-12-15","practice_count":3,"duration_seconds":300}
    ]'::jsonb
  );
  assert (result->>'enabled')::boolean = true;
  assert (result->>'practice_count')::bigint = 8;
  assert (result->>'practice_duration_seconds')::bigint = 720;
  assert (result->>'active_days')::bigint = 3;
  assert (result->>'last_practiced_at')::timestamptz = timestamptz '2026-12-15 12:00:00+00';

  -- 同一设备重试不会累加。
  result := public.sync_community_practice_stats(
    device_b,
    timestamptz '2026-12-15 12:00:00+00',
    '[
      {"date":"2026-12-14","practice_count":2,"duration_seconds":240},
      {"date":"2026-12-15","practice_count":3,"duration_seconds":300}
    ]'::jsonb
  );
  assert (result->>'practice_count')::bigint = 8;
  assert (result->>'practice_duration_seconds')::bigint = 720;
  assert (result->>'active_days')::bigint = 3;

  -- 替换设备 A 的每日行：A 的旧日期 12-17 被删除，B 的数据不受影响。
  result := public.sync_community_practice_stats(
    device_a,
    timestamptz '2026-12-14 10:00:00+00',
    '[{"date":"2026-12-14","practice_count":4,"duration_seconds":400}]'::jsonb
  );
  assert (result->>'enabled')::boolean = true;
  assert (result->>'practice_count')::bigint = 9;
  assert (result->>'practice_duration_seconds')::bigint = 940;
  assert (result->>'active_days')::bigint = 2;
  assert (result->>'last_practiced_at')::timestamptz = timestamptz '2026-12-15 12:00:00+00';

  begin
    perform public.sync_community_practice_stats(
      device_a, null,
      '[
        {"date":"2026-12-14","practice_count":1,"duration_seconds":1},
        {"date":"2026-12-14","practice_count":2,"duration_seconds":2}
      ]'::jsonb
    );
    raise exception 'Duplicate dates must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sync_community_practice_stats(
      device_a, null, '[{"date":"2026-12-14","practice_count":0,"duration_seconds":1}]'::jsonb);
    raise exception 'Zero practice count must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sync_community_practice_stats(
      device_a, null, '[{"date":"2026-12-14","practice_count":1,"duration_seconds":-1}]'::jsonb);
    raise exception 'Negative duration must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sync_community_practice_stats(
      device_a, null, '[{"date":"2026-02-30","practice_count":1,"duration_seconds":1}]'::jsonb);
    raise exception 'Invalid calendar date must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sync_community_practice_stats(
      device_a, null, '[{"date":"2999-01-01","practice_count":1,"duration_seconds":1}]'::jsonb);
    raise exception 'Future date must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.sync_community_practice_stats(
      device_a, null, '{"date":"2026-12-14"}'::jsonb);
    raise exception 'Non-array days must be rejected';
  exception when invalid_parameter_value then null;
  end;
  sharing := public.get_community_practice_sharing();
  assert (sharing->>'practice_count')::bigint = 9;
  assert (sharing->>'practice_duration_seconds')::bigint = 940;

  -- 另一账号默认开启，独立聚合且不影响第一账号。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000072', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000072"}', true);
  sharing := public.get_community_practice_sharing();
  assert (sharing->>'enabled')::boolean = true;
  assert (sharing->>'practice_count')::bigint = 0;
  result := public.sync_community_practice_stats(
    device_c,
    timestamptz '2026-12-16 10:00:00+00',
    '[{"date":"2026-12-16","practice_count":7,"duration_seconds":700}]'::jsonb
  );
  assert (result->>'enabled')::boolean = true;
  assert (result->>'practice_count')::bigint = 7;
  assert (result->>'last_practiced_at')::timestamptz = timestamptz '2026-12-16 10:00:00+00';

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000071', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000071"}', true);
  sharing := public.get_community_practice_sharing();
  assert (sharing->>'practice_count')::bigint = 9;
  assert (sharing->>'practice_duration_seconds')::bigint = 940;

  -- 退出社区统计：清理该账号所有设备数据并记录关闭状态；之后 sync 不会重新开启。
  result := public.set_community_practice_sharing(false, device_a, null, '[]'::jsonb);
  assert (result->>'enabled')::boolean = false;
  assert (result->>'practice_count')::bigint = 0;
  result := public.sync_community_practice_stats(
    device_a,
    timestamptz '2026-12-14 10:00:00+00',
    '[{"date":"2026-12-14","practice_count":4,"duration_seconds":400}]'::jsonb
  );
  assert (result->>'enabled')::boolean = false;
  assert (result->>'practice_count')::bigint = 0;
  assert (public.delete_community_score('00000000-0000-4000-8000-0000000000a1')) = true;
  assert not exists (select 1 from public.list_my_community_scores());

  -- 内部辅助函数与表不能直接调用/读写。
  begin
    perform public.community_practice_replace_days(
      '00000000-0000-4000-8000-000000000071', device_a, null, '[]'::jsonb);
    raise exception 'Internal practice helper must not be executable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.community_practice_shares;
    raise exception 'Practice sharing table must not be directly readable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.community_practice_devices;
    raise exception 'Practice devices table must not be directly readable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.community_practice_daily;
    raise exception 'Practice daily table must not be directly readable';
  exception when insufficient_privilege then null;
  end;
  begin
    perform owner_id from public.community_scores;
    raise exception 'owner_id must not be directly readable';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

do $$
begin
  -- 第一账号已退出社区统计并删除曲谱；第二账号数据保留。
  assert exists (
    select 1 from public.community_practice_shares
    where user_id = '00000000-0000-4000-8000-000000000071' and enabled = false
  );
  assert not exists (
    select 1 from public.community_practice_devices where user_id = '00000000-0000-4000-8000-000000000071'
  );
  assert not exists (
    select 1 from public.community_practice_daily where user_id = '00000000-0000-4000-8000-000000000071'
  );
  assert exists (
    select 1 from public.community_practice_shares
    where user_id = '00000000-0000-4000-8000-000000000072' and enabled = true
  );
  assert exists (
    select 1 from public.community_practice_daily
    where user_id = '00000000-0000-4000-8000-000000000072'
      and practice_date = date '2026-12-16'
      and practice_count = 7
      and duration_seconds = 700
  );
  assert exists (
    select 1 from public.community_scores where id = '00000000-0000-4000-8000-0000000000a3'
  );
  assert not exists (
    select 1 from public.community_scores where id in (
      '00000000-0000-4000-8000-0000000000a1',
      '00000000-0000-4000-8000-0000000000a2'
    )
  );
end;
$$;

set local role anon;

do $$
begin
  begin
    perform 1 from public.list_my_community_scores();
    raise exception 'Anonymous users must not list my community scores';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.delete_community_score('00000000-0000-4000-8000-0000000000a3');
    raise exception 'Anonymous users must not delete community scores';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.get_community_practice_sharing();
    raise exception 'Anonymous users must not read practice sharing';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.set_community_practice_sharing(
      true, '00000000-0000-4000-8000-0000000000b3', null, '[]'::jsonb);
    raise exception 'Anonymous users must not set practice sharing';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.sync_community_practice_stats('00000000-0000-4000-8000-0000000000b3', null, '[]'::jsonb);
    raise exception 'Anonymous users must not sync practice stats';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.community_practice_shares;
    raise exception 'Practice sharing table must not be directly readable by anon';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

rollback;
