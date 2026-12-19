-- Run after all migrations in a test project. All fixtures are rolled back.
begin;

insert into public.community_invites (code_hash) values
  (repeat('1', 64)), (repeat('2', 64)), (repeat('3', 64)), (repeat('4', 64)),
  (repeat('5', 64)), (repeat('6', 64)), (repeat('7', 64));

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-000000000091', 'calendar_test_a@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'calendar_test_a', 'nickname', '日历甲', 'invite_hash', repeat('1', 64)))),
  ('00000000-0000-4000-8000-000000000092', 'calendar_test_b@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'calendar_test_b', 'nickname', '日历乙', 'invite_hash', repeat('2', 64)))),
  ('00000000-0000-4000-8000-000000000093', 'calendar_test_c@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'calendar_test_c', 'nickname', '日历丙', 'invite_hash', repeat('3', 64)))),
  ('00000000-0000-4000-8000-000000000094', 'calendar_test_d@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'calendar_test_d', 'nickname', '日历丁', 'invite_hash', repeat('5', 64)))),
  ('00000000-0000-4000-8000-000000000095', 'calendar_test_e@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'calendar_test_e', 'nickname', '日历戊', 'invite_hash', repeat('6', 64)))),
  ('00000000-0000-4000-8000-000000000096', 'calendar_test_f@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'calendar_test_f', 'nickname', '日历己', 'invite_hash', repeat('7', 64))));

update public.community_profiles
   set avatar_url = case user_id
     when '00000000-0000-4000-8000-000000000091' then 'https://images.xxapi.cn/images/head/calendar_a.jpg'
     when '00000000-0000-4000-8000-000000000093' then 'https://images.xxapi.cn/images/head/calendar_c.jpg'
     when '00000000-0000-4000-8000-000000000094' then 'https://images.xxapi.cn/images/head/calendar_d.jpg'
     when '00000000-0000-4000-8000-000000000095' then 'https://images.xxapi.cn/images/head/calendar_e.jpg'
     when '00000000-0000-4000-8000-000000000096' then 'https://images.xxapi.cn/images/head/calendar_f.jpg'
   end
 where user_id in (
   '00000000-0000-4000-8000-000000000091',
   '00000000-0000-4000-8000-000000000093',
   '00000000-0000-4000-8000-000000000094',
   '00000000-0000-4000-8000-000000000095',
   '00000000-0000-4000-8000-000000000096'
 );

do $$
declare
  utc_today date := (now() at time zone 'UTC')::date;
  main_day date := utc_today - 10;
  avatar_day date := utc_today - 12;
begin
  assert (select count(*) from public.community_practice_shares
    where user_id in (
      '00000000-0000-4000-8000-000000000091',
      '00000000-0000-4000-8000-000000000092',
      '00000000-0000-4000-8000-000000000093',
      '00000000-0000-4000-8000-000000000094',
      '00000000-0000-4000-8000-000000000095',
      '00000000-0000-4000-8000-000000000096'
    ) and enabled = true) = 6;

  -- 生产库可能已有真实练习记录：选择一个没有历史行的日期，避免断言受现有数据影响。
  while exists (
    select 1 from public.community_practice_daily where practice_date = main_day
  ) loop
    main_day := main_day - 1;
    if main_day < utc_today - 300 then
      raise exception 'No empty practice date available for calendar test';
    end if;
  end loop;

  while exists (
    select 1 from public.community_practice_daily where practice_date = avatar_day
  ) or avatar_day = main_day loop
    avatar_day := avatar_day - 1;
    if avatar_day < utc_today - 300 then
      raise exception 'No empty avatar practice date available for calendar test';
    end if;
  end loop;

  perform set_config('test.calendar_main_day', main_day::text, true);
  perform set_config('test.calendar_avatar_day', avatar_day::text, true);
  perform set_config('test.calendar_boundary_min_day', (utc_today - 372)::text, true);
  perform set_config('test.calendar_boundary_out_day', (utc_today - 373)::text, true);
  perform set_config('test.calendar_boundary_max_day', (utc_today + 1)::text, true);
end;
$$;

set local role authenticated;

do $$
declare
  main_day date := current_setting('test.calendar_main_day')::date;
  avatar_day date := current_setting('test.calendar_avatar_day')::date;
  boundary_min_day date := current_setting('test.calendar_boundary_min_day')::date;
  boundary_out_day date := current_setting('test.calendar_boundary_out_day')::date;
  boundary_max_day date := current_setting('test.calendar_boundary_max_day')::date;
  device_a1 uuid := '00000000-0000-4000-8000-0000000001a1';
  device_a2 uuid := '00000000-0000-4000-8000-0000000001a2';
  device_b1 uuid := '00000000-0000-4000-8000-0000000001b1';
  device_c1 uuid := '00000000-0000-4000-8000-0000000001c1';
  avatar_device_a uuid := '00000000-0000-4000-8000-0000000003a1';
  avatar_device_b uuid := '00000000-0000-4000-8000-0000000003b1';
  avatar_device_c uuid := '00000000-0000-4000-8000-0000000003c1';
  avatar_device_d uuid := '00000000-0000-4000-8000-0000000003d1';
  avatar_device_e uuid := '00000000-0000-4000-8000-0000000003e1';
  avatar_device_f uuid := '00000000-0000-4000-8000-0000000003f1';
  boundary_a uuid := '00000000-0000-4000-8000-0000000002a1';
  boundary_b uuid := '00000000-0000-4000-8000-0000000002b1';
  boundary_c uuid := '00000000-0000-4000-8000-0000000002c1';
  result jsonb;
  row_count integer;
  participants integer;
  practice_total bigint;
  duration_total bigint;
  avatars text[];
  nicknames text[];
begin

  -- 只有一个账号练习也公开当天汇总。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000091', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000091"}', true);
  result := public.sync_community_practice_stats(
    device_a1,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(main_day, 'YYYY-MM-DD'), 'practice_count', 2, 'duration_seconds', 100
    ))
  );
  assert (result->>'practice_count')::bigint = 2;

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 1 and practice_total = 2 and duration_total = 100;

  select participant_avatars, participant_nicknames into avatars, nicknames
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert avatars = array['https://images.xxapi.cn/images/head/calendar_a.jpg'];
  assert nicknames = array['日历甲'];

  -- 同一账号两台设备的遍数与时长相加，仍只算 1 人。
  result := public.sync_community_practice_stats(
    device_a2,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(main_day, 'YYYY-MM-DD'), 'practice_count', 3, 'duration_seconds', 200
    ))
  );
  assert (result->>'practice_count')::bigint = 5;

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 1 and practice_total = 5 and duration_total = 300;

  -- 乙设备重复同步整批替换自己的每日行，不累加。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000092', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000092"}', true);
  result := public.sync_community_practice_stats(
    device_b1,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(main_day, 'YYYY-MM-DD'), 'practice_count', 9, 'duration_seconds', 900
    ))
  );
  assert (result->>'practice_count')::bigint = 9;
  result := public.sync_community_practice_stats(
    device_b1,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(main_day, 'YYYY-MM-DD'), 'practice_count', 4, 'duration_seconds', 300
    ))
  );
  assert (result->>'practice_count')::bigint = 4;
  assert (result->>'practice_duration_seconds')::bigint = 300;

  -- 甲乙两个账号：2 人、9 遍、600 秒。
  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 2 and practice_total = 9 and duration_total = 600;

  -- 甲手机重复同步仍是 2 遍，不把 5 遍变成 7 遍。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000091', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000091"}', true);
  result := public.sync_community_practice_stats(
    device_a1,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(main_day, 'YYYY-MM-DD'), 'practice_count', 2, 'duration_seconds', 100
    ))
  );
  assert (result->>'practice_count')::bigint = 5;

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 2 and practice_total = 9 and duration_total = 600;

  -- 丙练 1 遍后：3 人、10 遍、650 秒。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000093', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000093"}', true);
  result := public.sync_community_practice_stats(
    device_c1,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(main_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 50
    ))
  );
  assert (result->>'practice_count')::bigint = 1;

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 3;
  assert practice_total = 10;
  assert duration_total = 650;

  -- 当天参与者头像与昵称按练习遍数降序一一对应，最多返回 5 个；未设置头像的位置保留 null。
  select participant_avatars, participant_nicknames into avatars, nicknames
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/calendar_a.jpg',
    null,
    'https://images.xxapi.cn/images/head/calendar_c.jpg'
  ];
  assert nicknames = array['日历甲', '日历乙', '日历丙'];

  -- 6 个账号练习：仅返回前 5 个头像与昵称，按当天练习遍数降序排列。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000091', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000091"}', true);
  perform public.sync_community_practice_stats(
    avatar_device_a,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(avatar_day, 'YYYY-MM-DD'), 'practice_count', 6, 'duration_seconds', 60
    ))
  );
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000092', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000092"}', true);
  perform public.sync_community_practice_stats(
    avatar_device_b,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(avatar_day, 'YYYY-MM-DD'), 'practice_count', 5, 'duration_seconds', 50
    ))
  );
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000093', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000093"}', true);
  perform public.sync_community_practice_stats(
    avatar_device_c,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(avatar_day, 'YYYY-MM-DD'), 'practice_count', 4, 'duration_seconds', 40
    ))
  );
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000094', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000094"}', true);
  perform public.sync_community_practice_stats(
    avatar_device_d,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(avatar_day, 'YYYY-MM-DD'), 'practice_count', 3, 'duration_seconds', 30
    ))
  );
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000095', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000095"}', true);
  perform public.sync_community_practice_stats(
    avatar_device_e,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(avatar_day, 'YYYY-MM-DD'), 'practice_count', 2, 'duration_seconds', 20
    ))
  );
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000096', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000096"}', true);
  perform public.sync_community_practice_stats(
    avatar_device_f,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(avatar_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 10
    ))
  );

  select participant_count, participant_avatars, participant_nicknames
    into participants, avatars, nicknames
  from public.get_community_practice_calendar()
  where practice_date = avatar_day;
  assert participants = 6;
  assert cardinality(avatars) = 5;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/calendar_a.jpg',
    null,
    'https://images.xxapi.cn/images/head/calendar_c.jpg',
    'https://images.xxapi.cn/images/head/calendar_d.jpg',
    'https://images.xxapi.cn/images/head/calendar_e.jpg'
  ];
  assert cardinality(nicknames) = 5;
  assert nicknames = array['日历甲', '日历乙', '日历丙', '日历丁', '日历戊'];

  -- 服务端窗口：最近 53 周并为 UTC 前后本地日期各预留一天；旧记录缺时长按 0 返回。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000091', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000091"}', true);
  perform public.sync_community_practice_stats(
    boundary_a,
    null,
    jsonb_build_array(
      jsonb_build_object('date', to_char(boundary_min_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 10),
      jsonb_build_object('date', to_char(boundary_out_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 0),
      jsonb_build_object('date', to_char(boundary_max_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 0)
    )
  );

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = boundary_min_day;
  assert participants = 1 and practice_total = 1 and duration_total = 10;

  select count(*) into row_count
  from public.get_community_practice_calendar()
  where practice_date = boundary_out_day;
  assert row_count = 0;

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = boundary_max_day;
  assert participants = 1 and practice_total = 1 and duration_total = 0;

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000092', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000092"}', true);
  perform public.sync_community_practice_stats(
    boundary_b,
    null,
    jsonb_build_array(
      jsonb_build_object('date', to_char(boundary_min_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 20),
      jsonb_build_object('date', to_char(boundary_out_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 0),
      jsonb_build_object('date', to_char(boundary_max_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 0)
    )
  );
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000093', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000093"}', true);
  perform public.sync_community_practice_stats(
    boundary_c,
    null,
    jsonb_build_array(
      jsonb_build_object('date', to_char(boundary_min_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 0),
      jsonb_build_object('date', to_char(boundary_out_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 0),
      jsonb_build_object('date', to_char(boundary_max_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 0)
    )
  );

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = boundary_min_day;
  assert participants = 3 and practice_total = 3 and duration_total = 30;

  select count(*) into row_count
  from public.get_community_practice_calendar()
  where practice_date = boundary_out_day;
  assert row_count = 0;

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = boundary_max_day;
  assert participants = 3 and practice_total = 3 and duration_total = 0;

  -- 丙退出统计：数据删除后不再计入，甲乙两个账号的汇总与头像仍保留；退出后同步不会重新写入。
  result := public.set_community_practice_sharing(false, device_c1, null, '[]'::jsonb);
  assert (result->>'enabled')::boolean = false;
  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 2 and practice_total = 9 and duration_total = 600;

  select participant_avatars, participant_nicknames into avatars, nicknames
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert avatars = array['https://images.xxapi.cn/images/head/calendar_a.jpg', null];
  assert nicknames = array['日历甲', '日历乙'];

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = boundary_min_day;
  assert participants = 2 and practice_total = 2 and duration_total = 30;

  result := public.sync_community_practice_stats(
    device_c1,
    null,
    jsonb_build_array(jsonb_build_object(
      'date', to_char(main_day, 'YYYY-MM-DD'), 'practice_count', 1, 'duration_seconds', 50
    ))
  );
  assert (result->>'enabled')::boolean = false;
  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 2 and practice_total = 9 and duration_total = 600;

  -- 已登录用户也不能直接读取统计底表。
  begin
    perform 1 from public.community_practice_shares;
    raise exception 'Practice shares table must not be directly readable';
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
end;
$$;

reset role;

do $$
declare
  main_day date := current_setting('test.calendar_main_day')::date;
  participants integer;
  practice_total bigint;
  duration_total bigint;
  avatars text[];
  nicknames text[];
begin
  -- 即使每日行仍存在，enabled=false 的账号也不计入公开汇总；重新开启后才参与。
  insert into public.community_practice_devices (user_id, device_id, last_practiced_at, updated_at)
    values ('00000000-0000-4000-8000-000000000093', '00000000-0000-4000-8000-0000000001c9', null, now());
  insert into public.community_practice_daily (
    user_id, device_id, practice_date, practice_count, duration_seconds
  ) values (
    '00000000-0000-4000-8000-000000000093', '00000000-0000-4000-8000-0000000001c9', main_day, 1, 50
  );

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 2 and practice_total = 9 and duration_total = 600;

  update public.community_practice_shares
     set enabled = true
   where user_id = '00000000-0000-4000-8000-000000000093';

  select participant_count, practice_count, duration_seconds
    into participants, practice_total, duration_total
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 3 and practice_total = 10 and duration_total = 650;

  select participant_avatars, participant_nicknames into avatars, nicknames
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/calendar_a.jpg',
    null,
    'https://images.xxapi.cn/images/head/calendar_c.jpg'
  ];
  assert nicknames = array['日历甲', '日历乙', '日历丙'];
end;
$$;

set local role anon;

do $$
declare
  main_day date := current_setting('test.calendar_main_day')::date;
  participants integer;
  practice_total bigint;
  duration_total bigint;
  avatars text[];
  nicknames text[];
begin
  -- 游客也能读取公开汇总与参与者头像、昵称，但看不到任何底表。
  select participant_count, practice_count, duration_seconds, participant_avatars, participant_nicknames
    into participants, practice_total, duration_total, avatars, nicknames
  from public.get_community_practice_calendar()
  where practice_date = main_day;
  assert participants = 3 and practice_total = 10 and duration_total = 650;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/calendar_a.jpg',
    null,
    'https://images.xxapi.cn/images/head/calendar_c.jpg'
  ];
  assert nicknames = array['日历甲', '日历乙', '日历丙'];

  begin
    perform 1 from public.community_practice_shares;
    raise exception 'Anonymous users must not read practice shares';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.community_practice_devices;
    raise exception 'Anonymous users must not read practice devices';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.community_practice_daily;
    raise exception 'Anonymous users must not read practice daily rows';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

rollback;
