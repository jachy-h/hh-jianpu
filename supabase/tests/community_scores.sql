-- Run after all migrations in a test project. The test data is rolled back.
begin;

insert into public.community_invites (code_hash) values (repeat('1', 64)), (repeat('2', 64));
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-000000000001', 'publish_test_one@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'publish_test_one', 'nickname', '发布测试一', 'invite_hash', repeat('1', 64)))),
  ('00000000-0000-4000-8000-000000000002', 'publish_test_two@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'publish_test_two', 'nickname', '发布测试二', 'invite_hash', repeat('2', 64))));

-- 模拟迁移前已经存在的同源码、不同分享展示名的旧重复条目。
insert into public.community_scores (owner_id, title, source, request_id) values
  ('00000000-0000-4000-8000-000000000001', '旧重复条目 A ' || gen_random_uuid(), 'L 1 2 3 |', gen_random_uuid()),
  ('00000000-0000-4000-8000-000000000001', '旧重复条目 B ' || gen_random_uuid(), 'L 1 2 3 |', gen_random_uuid());

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001"}', true);

do $$
declare
  result jsonb;
  score_id uuid;
  other_score_id uuid;
  original_name text := '社区测试 AbC ' || gen_random_uuid()::text;
  first_request uuid := gen_random_uuid();
  overwrite_request uuid := gen_random_uuid();
begin
  result := public.publish_community_score(
    original_name, 'Q 1 2 3 4 |', first_request, null, null, array[' 古风 ', '流行', '古风']);
  assert result->>'status' = 'published' and result->>'version' = '1';
  assert result->>'short_id' ~ '^c_[0-9a-z]{12,}$';
  assert result->>'source_hash' ~ '^[0-9a-f]{64}$';
  assert result->'tags' = '["古风","流行"]'::jsonb;
  assert not (result ? 'can_overwrite');
  score_id := (result->>'id')::uuid;
  assert (select tags from public.community_score_feed where id = score_id) = array['古风', '流行'];

  result := public.publish_community_score(
    original_name, 'Q 1 2 3 4 |', first_request, null, null, array[' 古风 ', '流行', '古风']);
  assert result->>'status' = 'published' and (result->>'id')::uuid = score_id;
  assert result->>'version' = '1' and result->'tags' = '["古风","流行"]'::jsonb;
  assert result->>'short_id' = (select short_id from public.community_score_feed where id = score_id);

  -- 已发布曲谱不可覆盖：带覆盖目标一律拒绝，原行内容不变。
  begin
    perform public.publish_community_score(
      original_name, 'Q 4 3 2 1 |', overwrite_request, score_id, 1, array['新标签']);
    raise exception 'Overwrite must be rejected';
  exception when invalid_parameter_value then
    null;
  end;
  assert (select source from public.community_score_feed where id = score_id) = 'Q 1 2 3 4 |';
  assert (select version from public.community_score_feed where id = score_id) = 1;
  assert (select tags from public.community_score_feed where id = score_id) = array['古风', '流行'];

  -- 源码不同但分享名相同：作为一首新的社区曲谱发布，旧曲谱保持不变。
  result := public.publish_community_score(
    original_name, 'Q 4 3 2 1 |', gen_random_uuid(), null, null, array['新标签']);
  assert result->>'status' = 'published' and result->>'version' = '1';
  assert (result->>'id')::uuid <> score_id;
  assert result->>'title' = original_name;
  assert result->>'source_hash' <> (select source_hash from public.community_score_feed where id = score_id);
  other_score_id := (result->>'id')::uuid;
  assert (select source from public.community_score_feed where id = score_id) = 'Q 1 2 3 4 |';
  assert (select source from public.community_score_feed where id = other_score_id) = 'Q 4 3 2 1 |';

  begin
    perform public.publish_community_score(
      original_name, 'Q 1 1 1 1 |', gen_random_uuid(), other_score_id, 1, array['冲突']);
    raise exception 'Expected overwrite to be rejected';
  exception when invalid_parameter_value then
    null;
  end;
  assert (select source from public.community_score_feed where id = other_score_id) = 'Q 4 3 2 1 |';
  assert (select version from public.community_score_feed where id = other_score_id) = 1;

  begin
    perform public.publish_community_score(
      original_name || ' 过多标签', 'Q 1 2 3 4 |', gen_random_uuid(), null, null,
      array['一', '二', '三', '四', '五', '六']);
    raise exception 'More than five tags must be rejected';
  exception when invalid_parameter_value then
    null;
  end;

  begin
    perform public.publish_community_score(
      original_name || ' 标签过长', 'Q 1 2 3 4 |', gen_random_uuid(), null, null,
      array[repeat('长', 21)]);
    raise exception 'Tags longer than 20 characters must be rejected';
  exception when invalid_parameter_value then
    null;
  end;

  begin
    perform public.publish_community_score(
      original_name || ' 控制字符', 'Q 1 2 3 4 |', gen_random_uuid(), null, null, array[E'bad\ntag']);
    raise exception 'Tags with control characters must be rejected';
  exception when invalid_parameter_value then
    null;
  end;

  begin
    perform public.publish_community_score(
      original_name || ' 空标签', 'Q 1 2 3 4 |', gen_random_uuid(), null, null, array[' ']);
    raise exception 'Blank tags must be rejected';
  exception when invalid_parameter_value then
    null;
  end;

  assert not exists (
    select 1 from public.community_score_feed
    where title like original_name || ' %'
  );

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002"}', true);

  begin
    perform public.publish_community_score(
      original_name, 'Q 1 1 1 1 |', gen_random_uuid(), score_id, 2, array['别人的']);
    raise exception 'Other accounts cannot overwrite either';
  exception when invalid_parameter_value then
    null;
  end;
  assert (select source from public.community_score_feed where id = score_id) = 'Q 1 2 3 4 |';
  assert (select tags from public.community_score_feed where id = score_id) = array['古风', '流行'];

  result := public.publish_community_score(
    original_name || ' 合奏版', 'Q 1 1 1 1 |', gen_random_uuid());
  assert result->>'status' = 'published' and (result->>'id')::uuid <> score_id;
  assert result->>'short_id' <> (select short_id from public.community_score_feed where id = score_id);
  assert result->'tags' = '[]'::jsonb;

  result := public.publish_community_score(
    original_name || ' 最多五标签', 'Q 5 6 5 6 |', gen_random_uuid(), null, null,
    array['流行', '古风', '民谣', '钢琴', '洞箫']);
  assert result->>'status' = 'published';
  assert result->'tags' = '["流行","古风","民谣","钢琴","洞箫"]'::jsonb;

  assert (
    select coalesce(jsonb_agg(tag order by tag), '[]'::jsonb)
    from public.search_community_tags('流', 8)
  ) = '["流行"]'::jsonb;
  assert (
    select coalesce(jsonb_agg(tag order by tag), '[]'::jsonb)
    from public.search_community_tags('琴', 8)
  ) = '["钢琴"]'::jsonb;
  assert (
    select coalesce(jsonb_agg(tag order by tag), '[]'::jsonb)
    from public.search_community_tags('不存在的标签', 8)
  ) = '[]'::jsonb;

  -- 发布者本人可以更新标签，不改源码与版本号。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001"}', true);
  assert public.update_my_community_score_tags(score_id, array[' 古风 ', '新标签', '古风'])
    = array['古风', '新标签'];
  assert (select tags from public.community_score_feed where id = score_id) = array['古风', '新标签'];
  assert (select version from public.community_score_feed where id = score_id) = 1;
  assert (select source from public.community_score_feed where id = score_id) = 'Q 1 2 3 4 |';

  begin
    perform public.update_my_community_score_tags(score_id, array['一', '二', '三', '四', '五', '六']);
    raise exception 'More than five tags must be rejected';
  exception when invalid_parameter_value then
    null;
  end;

  -- 其他账号不能修改不属于自己的曲谱标签。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002"}', true);
  assert public.update_my_community_score_tags(score_id, array['篡改']) is null;
  assert (select tags from public.community_score_feed where id = score_id) = array['古风', '新标签'];

  begin
    update public.community_scores set source = 'Q 1 1 1 1 |' where id = score_id;
    raise exception 'Expected UPDATE to be denied';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

-- 源码去重与不可变发布。
do $$
declare
  result jsonb;
  score_a uuid;
  score_b uuid;
  score_new uuid;
  title_a text := '去重测试 ' || gen_random_uuid();
  hash_a text;
  hash_b text;
  new_hash text;
  legacy_first uuid;
  legacy_second uuid;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001"}', true);

  result := public.publish_community_score(
    title_a, E'标题：测试曲\n1 2 3 4 |', gen_random_uuid(), null, null, array['流行']);
  assert result->>'status' = 'published';
  score_a := (result->>'id')::uuid;
  hash_a := result->>'source_hash';
  assert hash_a ~ '^[0-9a-f]{64}$';
  assert (select source from public.community_score_feed where id = score_a) = E'标题：测试曲\n1 2 3 4 |';
  assert (select source_hash from public.community_score_feed where id = score_a) = hash_a;
  assert (select title from public.community_score_feed where id = score_a) = title_a;

  -- 相同完整源码、不同分享展示名：提示重复并链接到已有条目。
  result := public.publish_community_score(
    '另一个分享名 ' || gen_random_uuid(), E'标题：测试曲\n1 2 3 4 |', gen_random_uuid());
  assert result->>'status' = 'duplicate';
  assert (result->>'id')::uuid = score_a;
  assert result->>'short_id' = (select short_id from public.community_score_feed where id = score_a);

  -- 排版空格、内嵌标题、换行差异都按不同源码处理。
  result := public.publish_community_score(
    '空格不同 ' || gen_random_uuid(), E'标题：测试曲\n1  2 3 4 |', gen_random_uuid());
  assert result->>'status' = 'published';
  score_b := (result->>'id')::uuid;
  hash_b := result->>'source_hash';
  assert hash_b <> hash_a;
  result := public.publish_community_score(
    '内嵌标题不同 ' || gen_random_uuid(), E'标题：另一首\n1 2 3 4 |', gen_random_uuid());
  assert result->>'status' = 'published' and result->>'source_hash' <> hash_a;
  result := public.publish_community_score(
    '换行不同 ' || gen_random_uuid(), E'标题：测试曲\r\n1 2 3 4 |', gen_random_uuid());
  assert result->>'status' = 'published' and result->>'source_hash' <> hash_a;

  -- 另一账号复制旧重复源码也会被拦截。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002"}', true);
  result := public.publish_community_score('旧重复新发布 ' || gen_random_uuid(), 'L 1 2 3 |', gen_random_uuid());
  assert result->>'status' = 'duplicate';
  select id into legacy_first from public.community_score_feed where source = 'L 1 2 3 |' order by created_at, id limit 1;
  select id into legacy_second from public.community_score_feed where source = 'L 1 2 3 |' order by created_at desc, id desc limit 1;
  assert legacy_first <> legacy_second;

  -- 覆盖请求一律拒绝；本地修改后的源码用相同标题重新分享会创建新曲谱，旧曲谱不变。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001"}', true);
  begin
    perform public.publish_community_score(
      title_a, E'标题：测试曲\n5 6 7 1 |', gen_random_uuid(), score_a, 1, array['新版']);
    raise exception 'Expected overwrite to be rejected';
  exception when invalid_parameter_value then
    null;
  end;
  assert (select source from public.community_score_feed where id = score_a) = E'标题：测试曲\n1 2 3 4 |';
  assert (select version from public.community_score_feed where id = score_a) = 1;
  assert (select source_hash from public.community_score_feed where id = score_a) = hash_a;

  result := public.publish_community_score(
    title_a, E'标题：测试曲\n5 6 7 1 |', gen_random_uuid(), null, null, array['新版']);
  assert result->>'status' = 'published' and result->>'version' = '1';
  score_new := (result->>'id')::uuid;
  new_hash := result->>'source_hash';
  assert score_new <> score_a;
  assert new_hash <> hash_a;
  assert (select title from public.community_score_feed where id = score_new) = title_a;
  assert (select source from public.community_score_feed where id = score_a) = E'标题：测试曲\n1 2 3 4 |';

  -- 同一修改版源码再次发布（即使换分享名）仍是重复。
  result := public.publish_community_score(
    title_a || ' 再分享', E'标题：测试曲\n5 6 7 1 |', gen_random_uuid());
  assert result->>'status' = 'duplicate' and (result->>'id')::uuid = score_new;

  -- 原源码仍指向最早发布的条目。
  result := public.publish_community_score(
    title_a, E'标题：测试曲\n1 2 3 4 |', gen_random_uuid());
  assert result->>'status' = 'duplicate' and (result->>'id')::uuid = score_a;
end;
$$;

set local role anon;

do $$
begin
  assert exists (select id, title, source, version, updated_at from public.community_score_feed);
  assert exists (select short_id from public.community_score_feed where short_id ~ '^c_[0-9a-z]{12,}$');
  assert exists (select tags from public.community_score_feed where tags @> array['流行']);
  assert exists (select source_hash, created_at from public.community_score_feed where source_hash ~ '^[0-9a-f]{64}$');
  assert not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'community_scores' and column_name = 'title_key'
  );
  assert to_regclass('public.community_score_ratings') is null;
  assert to_regclass('public.community_score_rating_summary') is null;
  assert to_regprocedure('public.get_community_score_rating(text,text)') is null;
  assert to_regprocedure('public.rate_community_score(uuid,text,text,numeric,numeric,numeric,numeric,numeric,numeric)') is null;
  begin
    perform owner_id from public.community_scores;
    raise exception 'Expected owner_id read to be denied';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform tags from public.community_scores;
    raise exception 'Expected direct tags read to be denied';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform public.publish_community_score('Anonymous', 'Q 1 2 3 4 |', gen_random_uuid());
    raise exception 'Expected anonymous publication to be denied';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
