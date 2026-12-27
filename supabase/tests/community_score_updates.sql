-- 社区曲谱更新、版本冲突与衍生来源测试。测试数据在脚本结束后回滚。
begin;

insert into public.community_invites (code_hash) values (repeat('3', 64)), (repeat('4', 64));
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-000000000003', 'update_test_one@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'update_test_one', 'nickname', '更新测试一', 'invite_hash', repeat('3', 64)))),
  ('00000000-0000-4000-8000-000000000004', 'update_test_two@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'update_test_two', 'nickname', '更新测试二', 'invite_hash', repeat('4', 64))));

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003"}', true);

do $$
declare
  result jsonb;
  created jsonb;
  updated jsonb;
  conflict jsonb;
  rejected boolean;
  score_id uuid;
  short_id_value text;
  created_at_value timestamptz;
  update_request uuid := gen_random_uuid();
  derived_id uuid;
  original_title text := '更新测试 ' || gen_random_uuid()::text;
  original_source text := E'标题：更新测试\nQ 1 2 3 4 |';
  updated_source text := E'标题：更新测试\nQ 5 6 7 1 |';
  original_hash text;
begin
  -- 首次发布：记录初始快照。
  created := public.publish_community_score(
    original_title, original_source, gen_random_uuid(), null, null, array['古风']);
  assert created->>'status' = 'published' and created->>'version' = '1';
  assert created->>'owned' = 'true';
  assert created->>'parent_id' is null;
  score_id := (created->>'id')::uuid;
  short_id_value := created->>'short_id';
  original_hash := created->>'source_hash';
  select created_at::timestamptz into created_at_value from public.community_score_feed where id = score_id;

  -- 发布者通过同一社区 ID 更新：版本 +1，ID/短码/创建时间与来源不变。
  updated := public.update_my_community_score(
    score_id, 1, original_title || ' 修订', updated_source, update_request, array['流行', ' 古风 ']);
  assert updated->>'status' = 'published';
  assert (updated->>'id')::uuid = score_id;
  assert updated->>'short_id' = short_id_value;
  assert updated->>'version' = '2';
  assert updated->>'title' = original_title || ' 修订';
  assert updated->>'source_hash' <> original_hash;
  assert updated->'tags' = '["流行","古风"]'::jsonb;
  assert updated->>'parent_id' is null;
  assert (select source from public.community_scores where id = score_id) = updated_source;
  assert (select version from public.community_scores where id = score_id) = 2;
  assert (select created_at::timestamptz from public.community_score_feed where id = score_id) = created_at_value;
  assert (select short_id from public.community_score_feed where id = score_id) = short_id_value;
  assert (select source_hash from public.community_score_feed where id = score_id) = updated->>'source_hash';

  -- 同一 submission_id 重试保持幂等，不重复加版本。
  result := public.update_my_community_score(
    score_id, 1, original_title || ' 修订', updated_source, update_request, array['流行', ' 古风 ']);
  assert result->>'status' = 'published' and result->>'version' = '2';
  assert (select version from public.community_scores where id = score_id) = 2;

  -- 旧版本号提交不同内容返回 conflict，且不改写当前记录。
  conflict := public.update_my_community_score(
    score_id, 1, original_title, E'标题：过期\nQ 9 9 9 9 |', gen_random_uuid(), array['过期']);
  assert conflict->>'status' = 'conflict';
  assert (conflict->>'current_version')::integer = 2;
  assert conflict->>'source_hash' = updated->>'source_hash';
  assert (select source from public.community_scores where id = score_id) = updated_source;
  assert (select title from public.community_scores where id = score_id) = original_title || ' 修订';
  assert (select version from public.community_scores where id = score_id) = 2;

  -- 标签与标题校验沿用发布规则。
  rejected := false;
  begin
    perform public.update_my_community_score(
      score_id, 2, original_title, updated_source, gen_random_uuid(),
      array['一', '二', '三', '四', '五', '六']);
  exception when invalid_parameter_value then
    rejected := true;
  end;
  assert rejected;
  rejected := false;
  begin
    perform public.update_my_community_score(
      score_id, 2, E'非法\n标题', updated_source, gen_random_uuid(), array[]::text[]);
  exception when invalid_parameter_value then
    rejected := true;
  end;
  assert rejected;
  assert (select version from public.community_scores where id = score_id) = 2;

  -- 缺少参数/非法目标。
  rejected := false;
  begin
    perform public.update_my_community_score(null, 2, original_title, updated_source, gen_random_uuid());
  exception when invalid_parameter_value then
    rejected := true;
  end;
  assert rejected;

  -- 其他账号不能更新，也不能通过发布 RPC 覆盖。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004"}', true);
  result := public.update_my_community_score(
    score_id, 2, '篡改', E'标题：篡改\nQ 1 1 1 1 |', gen_random_uuid(), array['篡改']);
  assert result->>'status' = 'missing';
  assert (select source from public.community_scores where id = score_id) = updated_source;
  rejected := false;
  begin
    perform public.publish_community_score(
      '篡改', E'标题：篡改\nQ 1 1 1 1 |', gen_random_uuid(), score_id, 2, array['篡改']);
  exception when invalid_parameter_value then
    rejected := true;
  end;
  assert rejected;
  assert (select source from public.community_scores where id = score_id) = updated_source;

  -- 另一个账号携带来源发布衍生谱：新 ID、版本 1、记录父级快照，原曲谱不变。
  result := public.publish_community_score(
    '衍生测试 ' || gen_random_uuid()::text, E'标题：衍生\nQ 1 1 5 5 |', gen_random_uuid(),
    null, null, array['改编'], score_id, 1);
  assert result->>'status' = 'published' and result->>'version' = '1';
  assert (result->>'id')::uuid <> score_id;
  assert result->>'parent_id' = score_id::text;
  assert result->>'parent_short_id' = short_id_value;
  assert (result->>'parent_version')::integer = 1;
  assert result->>'owned' = 'true';
  derived_id := (result->>'id')::uuid;
  assert (select parent_id from public.community_score_feed where id = derived_id) = score_id;
  assert (select parent_short_id from public.community_score_feed where id = derived_id) = short_id_value;
  assert (select parent_version from public.community_score_feed where id = derived_id) = 1;
  assert (select parent_title from public.community_score_feed where id = derived_id) = original_title || ' 修订';
  assert (select source from public.community_score_feed where id = derived_id) = E'标题：衍生\nQ 1 1 5 5 |';
  assert (select source from public.community_scores where id = score_id) = updated_source;

  -- 非法来源：不存在的父级、超出父级版本、只传一半参数都被拒绝。
  rejected := false;
  begin
    perform public.publish_community_score(
      '非法来源一', 'Q 3 3 3 3 |', gen_random_uuid(), null, null, array[]::text[],
      gen_random_uuid(), 1);
  exception when invalid_parameter_value then
    rejected := true;
  end;
  assert rejected;
  rejected := false;
  begin
    perform public.publish_community_score(
      '非法来源二', 'Q 3 3 3 3 |', gen_random_uuid(), null, null, array[]::text[],
      score_id, 99);
  exception when invalid_parameter_value then
    rejected := true;
  end;
  assert rejected;
  rejected := false;
  begin
    perform public.publish_community_score(
      '非法来源三', 'Q 3 3 3 3 |', gen_random_uuid(), null, null, array[]::text[],
      score_id, null);
  exception when invalid_parameter_value then
    rejected := true;
  end;
  assert rejected;

  -- 衍生谱发布者之后只更新自己的新社区 ID；来源血缘保持不变。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000004', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000004"}', true);
  updated := public.update_my_community_score(
    derived_id, 1, '衍生测试修订', E'标题：衍生\nQ 2 2 2 2 |', gen_random_uuid(), array['改编']);
  assert updated->>'status' = 'published' and updated->>'version' = '2';
  assert updated->>'parent_id' = score_id::text;
  assert updated->>'parent_short_id' = short_id_value;
  assert (updated->>'parent_version')::integer = 1;

  -- 我分享的曲谱列表返回摘要与来源信息。
  assert exists (
    select 1 from public.list_my_community_scores()
    where id = derived_id and source_hash = updated->>'source_hash'
      and parent_id = score_id and parent_short_id = short_id_value and parent_version = 1
  );

  -- 父级删除后保留来源短码快照，parent_id 置空。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000003', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000003"}', true);
  assert public.delete_community_score(score_id);
  assert not exists (select 1 from public.community_scores where id = score_id);
  assert (select parent_id from public.community_score_feed where id = derived_id) is null;
  assert (select parent_short_id from public.community_score_feed where id = derived_id) = short_id_value;
  assert (select parent_version from public.community_score_feed where id = derived_id) = 1;
end;
$$;

set local role anon;

do $$
begin
  assert exists (select parent_short_id from public.community_score_feed where parent_short_id is not null);
  begin
    perform public.update_my_community_score(
      gen_random_uuid(), 1, '匿名', 'Q 1 2 3 4 |', gen_random_uuid());
    raise exception 'Anonymous users must not update scores';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
