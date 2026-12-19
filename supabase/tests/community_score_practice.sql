-- Run after all migrations in a test project. All fixtures are rolled back.
begin;

insert into public.community_invites (code_hash) values
  (repeat('d', 64)), (repeat('e', 64)), (repeat('f', 64));

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-0000000000f1', 'score_practice_a@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'score_practice_a', 'nickname', '练谱甲', 'invite_hash', repeat('d', 64)))),
  ('00000000-0000-4000-8000-0000000000f2', 'score_practice_b@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'score_practice_b', 'nickname', '练谱乙', 'invite_hash', repeat('e', 64)))),
  ('00000000-0000-4000-8000-0000000000f3', 'score_practice_c@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'score_practice_c', 'nickname', '练谱丙', 'invite_hash', repeat('f', 64))));

update public.community_profiles
   set avatar_url = case user_id
     when '00000000-0000-4000-8000-0000000000f1' then 'https://images.xxapi.cn/images/head/practice_a.jpg'
     when '00000000-0000-4000-8000-0000000000f2' then 'https://images.xxapi.cn/images/head/practice_b.jpg'
     when '00000000-0000-4000-8000-0000000000f3' then 'https://images.xxapi.cn/images/head/practice_c.jpg'
   end
 where user_id in (
   '00000000-0000-4000-8000-0000000000f1',
   '00000000-0000-4000-8000-0000000000f2',
   '00000000-0000-4000-8000-0000000000f3'
 );

insert into public.community_scores (id, owner_id, title, source, request_id, updated_at) values
  ('00000000-0000-4000-8000-0000000001f1', '00000000-0000-4000-8000-0000000000f1',
    '练习摘要测试一', 'Q 1 2 3 4 |', gen_random_uuid(), timestamptz '2026-12-10 10:00:00+00'),
  ('00000000-0000-4000-8000-0000000001f2', '00000000-0000-4000-8000-0000000000f1',
    '练习摘要测试二', 'Q 5 6 7 1 |', gen_random_uuid(), timestamptz '2026-12-10 11:00:00+00');

insert into public.community_scores (id, owner_id, title, source, request_id, updated_at, hidden_at) values
  ('00000000-0000-4000-8000-0000000001f3', '00000000-0000-4000-8000-0000000000f2',
    '练习摘要隐藏曲', 'Q 1 1 1 1 |', gen_random_uuid(), timestamptz '2026-12-10 12:00:00+00',
    timestamptz '2026-12-11 00:00:00+00');

set local role authenticated;

do $$
declare
  score_a uuid := '00000000-0000-4000-8000-0000000001f1';
  score_b uuid := '00000000-0000-4000-8000-0000000001f2';
  score_hidden uuid := '00000000-0000-4000-8000-0000000001f3';
  user_a uuid := '00000000-0000-4000-8000-0000000000f1';
  user_b uuid := '00000000-0000-4000-8000-0000000000f2';
  user_c uuid := '00000000-0000-4000-8000-0000000000f3';
  device_a1 uuid := '00000000-0000-4000-8000-0000000002f1';
  device_a2 uuid := '00000000-0000-4000-8000-0000000002f2';
  device_b uuid := '00000000-0000-4000-8000-0000000002f3';
  device_c uuid := '00000000-0000-4000-8000-0000000002f4';
  result boolean;
  participants integer;
  avatars text[];
  nicknames text[];
  latest timestamptz;
  row_count integer;
begin
  -- 未登录 / 无社区资料账号不能同步。
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.sync_community_practice_scores(device_a1, '[]'::jsonb);
    raise exception 'Anonymous sync should fail';
  exception when sqlstate '42501' then null;
  end;

  -- 甲设备 1 首次同步：只有 1 人练习。
  perform set_config('request.jwt.claim.sub', user_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_a)::text, true);
  result := public.sync_community_practice_scores(
    device_a1,
    jsonb_build_array(jsonb_build_object(
      'score_id', score_a,
      'last_practiced_at', '2026-12-10T10:00:00Z'
    ))
  );
  assert result;
  select s.participant_count, s.participant_avatars, s.participant_nicknames, s.last_practiced_at
    into participants, avatars, nicknames, latest
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 1;
  assert avatars = array['https://images.xxapi.cn/images/head/practice_a.jpg'];
  assert nicknames = array['练谱甲'];
  assert latest = timestamptz '2026-12-10 10:00:00+00';

  -- 同一账号第二台设备更新更晚：人数仍为 1，最近时间取最大。
  result := public.sync_community_practice_scores(
    device_a2,
    jsonb_build_array(jsonb_build_object(
      'score_id', score_a,
      'last_practiced_at', '2026-12-12T09:30:00Z'
    ))
  );
  assert result;
  select s.participant_count, s.last_practiced_at
    into participants, latest
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 1;
  assert latest = timestamptz '2026-12-12 09:30:00+00';

  -- 乙练习时间更早：按最近练习时间降序，甲在前乙在后。
  perform set_config('request.jwt.claim.sub', user_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_b)::text, true);
  perform public.sync_community_practice_scores(
    device_b,
    jsonb_build_array(jsonb_build_object(
      'score_id', score_a,
      'last_practiced_at', '2026-12-11T08:00:00Z'
    ))
  );

  select s.participant_count, s.participant_avatars, s.participant_nicknames, s.last_practiced_at
    into participants, avatars, nicknames, latest
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 2;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/practice_a.jpg',
    'https://images.xxapi.cn/images/head/practice_b.jpg'
  ];
  assert nicknames = array['练谱甲', '练谱乙'];
  assert latest = timestamptz '2026-12-12 09:30:00+00';

  -- 丙最近练习：成为排序第一。
  perform set_config('request.jwt.claim.sub', user_c::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_c)::text, true);
  perform public.sync_community_practice_scores(
    device_c,
    jsonb_build_array(jsonb_build_object(
      'score_id', score_a,
      'last_practiced_at', '2026-12-13T12:00:00Z'
    ))
  );
  select s.participant_count, s.participant_avatars, s.participant_nicknames, s.last_practiced_at
    into participants, avatars, nicknames, latest
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 3;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/practice_c.jpg',
    'https://images.xxapi.cn/images/head/practice_a.jpg',
    'https://images.xxapi.cn/images/head/practice_b.jpg'
  ];
  assert nicknames = array['练谱丙', '练谱甲', '练谱乙'];
  assert latest = timestamptz '2026-12-13 12:00:00+00';

  -- 甲另一台设备重试旧时间不会把该设备记录叠加，也不影响甲在另一台设备的最晚时间。
  perform set_config('request.jwt.claim.sub', user_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_a)::text, true);
  perform public.sync_community_practice_scores(
    device_a2,
    jsonb_build_array(jsonb_build_object(
      'score_id', score_a,
      'last_practiced_at', '2026-12-09T00:00:00Z'
    ))
  );
  select s.participant_count, s.last_practiced_at
    into participants, latest
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 3;
  assert latest = timestamptz '2026-12-13 12:00:00+00';

  -- 隐藏曲谱与不存在的曲谱跳过，不报错也不写入。
  perform public.sync_community_practice_scores(
    device_a2,
    jsonb_build_array(
      jsonb_build_object('score_id', score_hidden, 'last_practiced_at', '2026-12-13T13:00:00Z'),
      jsonb_build_object('score_id', gen_random_uuid(), 'last_practiced_at', '2026-12-13T13:00:00Z'),
      jsonb_build_object('score_id', score_b, 'last_practiced_at', '2026-12-13T14:00:00Z')
    )
  );
  select count(*) into row_count
    from public.get_community_score_practice_summaries(array[score_hidden]::uuid[]);
  assert row_count = 0;

  select s.participant_count, s.participant_avatars, s.participant_nicknames
    into participants, avatars, nicknames
    from public.get_community_score_practice_summaries(array[score_b]::uuid[]) s;
  assert participants = 1;
  assert avatars = array['https://images.xxapi.cn/images/head/practice_a.jpg'];
  assert nicknames = array['练谱甲'];

  -- 批量查询忽略隐藏曲谱，但返回可见曲谱。
  select count(*) into row_count
    from public.get_community_score_practice_summaries(array[score_a, score_b, score_hidden]::uuid[]);
  assert row_count = 2;

  -- 非法载荷被拒绝。
  begin
    perform public.sync_community_practice_scores(device_a1, '{}'::jsonb);
    raise exception 'Object payload should fail';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.sync_community_practice_scores(
      device_a1,
      jsonb_build_array(jsonb_build_object('score_id', 'not-a-uuid', 'last_practiced_at', '2026-12-10T10:00:00Z'))
    );
    raise exception 'Invalid score id should fail';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.sync_community_practice_scores(
      device_a1,
      jsonb_build_array(
        jsonb_build_object('score_id', score_a, 'last_practiced_at', '2026-12-10T10:00:00Z'),
        jsonb_build_object('score_id', score_a, 'last_practiced_at', '2026-12-11T10:00:00Z')
      )
    );
    raise exception 'Duplicate score should fail';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.sync_community_practice_scores(
      device_a1,
      jsonb_build_array(jsonb_build_object('score_id', score_a, 'last_practiced_at', '1999-12-31T23:59:59Z'))
    );
    raise exception 'Out of range practice time should fail';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.sync_community_practice_scores(
      device_a1,
      (select jsonb_agg(jsonb_build_object(
        'score_id', gen_random_uuid(), 'last_practiced_at', '2026-12-10T10:00:00Z'
      )) from generate_series(1, 2001))
    );
    raise exception 'Too many score practice entries should fail';
  exception when sqlstate '22023' then null;
  end;

  -- 批量读取超过 60 首被拒绝。
  begin
    perform * from public.get_community_score_practice_summaries(
      (select array_agg(gen_random_uuid()) from generate_series(1, 61))
    );
    raise exception 'Too many requested scores should fail';
  exception when sqlstate '22023' then null;
  end;

  -- 乙关闭社区统计：其设备与按曲谱记录被级联删除，重新同步也不会恢复写入。
  perform set_config('request.jwt.claim.sub', user_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_b)::text, true);
  perform public.set_community_practice_sharing(false, device_b, null, '[]'::jsonb);
  select s.participant_count, s.participant_avatars, s.participant_nicknames
    into participants, avatars, nicknames
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 2;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/practice_c.jpg',
    'https://images.xxapi.cn/images/head/practice_a.jpg'
  ];
  assert nicknames = array['练谱丙', '练谱甲'];

  result := public.sync_community_practice_scores(
    device_b,
    jsonb_build_array(jsonb_build_object(
      'score_id', score_a,
      'last_practiced_at', '2026-12-18T12:00:00Z'
    ))
  );
  assert not result;
  select s.participant_count
    into participants
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 2;

  -- 登录用户不能直接读取底表。
  begin
    perform 1 from public.community_practice_scores;
    raise exception 'Practice scores table must not be directly readable';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- 删除曲谱后按曲谱记录级联删除（以数据库 owner 身份检查底表）。
reset role;

do $$
declare
  score_b uuid := '00000000-0000-4000-8000-0000000001f2';
  row_count integer;
begin
  delete from public.community_scores where id = score_b;
  select count(*) into row_count
    from public.community_practice_scores where score_id = score_b;
  assert row_count = 0;
end;
$$;

set local role anon;

do $$
declare
  score_a uuid := '00000000-0000-4000-8000-0000000001f1';
  participants integer;
  avatars text[];
  nicknames text[];
begin
  -- 游客可读取公开摘要，但仍不能读底表。
  select s.participant_count, s.participant_avatars, s.participant_nicknames
    into participants, avatars, nicknames
    from public.get_community_score_practice_summaries(array[score_a]::uuid[]) s;
  assert participants = 2;
  assert avatars = array[
    'https://images.xxapi.cn/images/head/practice_c.jpg',
    'https://images.xxapi.cn/images/head/practice_a.jpg'
  ];
  assert nicknames = array['练谱丙', '练谱甲'];

  begin
    perform 1 from public.community_practice_scores;
    raise exception 'Anonymous users must not read practice scores';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
