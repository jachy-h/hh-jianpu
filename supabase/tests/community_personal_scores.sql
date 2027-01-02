-- 「我的谱子」云存储回归测试；全部夹具在事务内回滚。
begin;

insert into public.community_invites (code_hash) values
  (repeat('c', 64)), (repeat('d', 64)), (repeat('e', 64));

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-0000000000c1', 'cloud_score_a@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'cloud_score_a', 'nickname', '云谱测试甲', 'invite_hash', repeat('c', 64)))),
  ('00000000-0000-4000-8000-0000000000c2', 'cloud_score_b@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'cloud_score_b', 'nickname', '云谱测试乙', 'invite_hash', repeat('d', 64)))),
  ('00000000-0000-4000-8000-0000000000c3', 'cloud_score_admin@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'cloud_score_admin', 'nickname', '云谱后台', 'invite_hash', repeat('e', 64))));

insert into product_analytics.maintainers (user_id)
  values ('00000000-0000-4000-8000-0000000000c3');

set local role authenticated;

do $$
declare
  user_a constant uuid := '00000000-0000-4000-8000-0000000000c1';
  user_b constant uuid := '00000000-0000-4000-8000-0000000000c2';
  admin_id constant uuid := '00000000-0000-4000-8000-0000000000c3';
  base_time constant bigint := 1700000000000;
  changes jsonb;
  item jsonb;
  result jsonb;
  snapshot jsonb;
  listing jsonb;
  source_hash text;
  index integer;
  matched integer;
begin
  perform set_config('request.jwt.claim.sub', user_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_a)::text, true);

  -- 默认上限 50，初始为空。
  snapshot := public.get_community_personal_scores('{}'::jsonb);
  assert (snapshot->>'limit')::integer = 50;
  assert (snapshot->>'default_limit')::integer = 50;
  assert (snapshot->>'used')::integer = 0;
  assert (snapshot->>'over_limit')::boolean = false;
  assert jsonb_array_length(snapshot->'scores') = 0;
  assert jsonb_array_length(snapshot->'tombstones') = 0;

  -- 写入第一首；相同内容重发幂等，不涨 revision。
  item := jsonb_build_object(
    'op', 'upsert', 'id', 'cloud-score-1', 'title', '云同步测试一',
    'source', E'---\n标题：云同步测试一\n---\n\nQ 1 2 3 4 |',
    'created_at', base_time, 'updated_at', base_time, 'base_revision', 0
  );
  result := public.push_community_personal_scores(jsonb_build_array(item));
  assert result->'results'->0->>'status' = 'applied';
  assert (result->'results'->0->>'revision')::bigint = 1;
  assert (result->>'used')::integer = 1;
  result := public.push_community_personal_scores(jsonb_build_array(item));
  assert result->'results'->0->>'status' = 'unchanged';
  assert (result->'results'->0->>'revision')::bigint = 1;

  -- 填满剩余 49 个额度，第 51 首被配额拒绝。
  changes := '[]'::jsonb;
  for index in 2..50 loop
    changes := changes || jsonb_build_array(jsonb_build_object(
      'op', 'upsert', 'id', 'cloud-score-' || index, 'title', '云同步测试' || index,
      'source', 'Q 1 2 3 4 | // ' || index,
      'created_at', base_time + index, 'updated_at', base_time + index, 'base_revision', 0
    ));
  end loop;
  result := public.push_community_personal_scores(changes);
  assert (result->>'used')::integer = 50;
  assert (result->>'over_limit')::boolean = false;
  assert not exists (
    select 1 from jsonb_array_elements(result->'results') entry
    where entry->>'status' <> 'applied'
  );

  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', 'cloud-score-51', 'title', '云同步测试51',
    'source', 'Q 1 2 3 4 | // 51',
    'created_at', base_time, 'updated_at', base_time, 'base_revision', 0
  )));
  assert result->'results'->0->>'status' = 'quota_exceeded';
  assert (result->>'used')::integer = 50;
  snapshot := public.get_community_personal_scores('{}'::jsonb);
  assert (snapshot->>'used')::integer = 50;
  select count(*) into matched from jsonb_array_elements(snapshot->'scores') entry where entry->>'id' = 'cloud-score-51';
  assert matched = 0;

  -- CAS：更新需要匹配 revision，过期版本返回冲突和当前行。
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', 'cloud-score-1', 'title', '云同步测试一改',
    'source', E'---\n标题：云同步测试一改\n---\n\nQ 5 6 7 1 |',
    'created_at', base_time, 'updated_at', base_time + 10, 'base_revision', 1
  )));
  assert result->'results'->0->>'status' = 'applied';
  assert (result->'results'->0->>'revision')::bigint = 2;
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', 'cloud-score-1', 'title', '过期修改',
    'source', 'Q 1 1 1 1 |',
    'created_at', base_time, 'updated_at', base_time + 20, 'base_revision', 1
  )));
  assert result->'results'->0->>'status' = 'conflict';
  assert result->'results'->0->'row'->>'title' = '云同步测试一改';
  assert (result->'results'->0->'row'->>'revision')::bigint = 2;

  -- 删除释放额度并写入 deleted 墓碑；过期 revision 不删除。
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'delete', 'id', 'cloud-score-2', 'base_revision', 99
  )));
  assert result->'results'->0->>'status' = 'conflict';
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'delete', 'id', 'cloud-score-2', 'base_revision', 1
  )));
  assert result->'results'->0->>'status' = 'applied';
  assert result->'results'->0->>'tombstone' = 'deleted';
  assert (result->>'used')::integer = 49;
  result := public.push_community_personal_scores(jsonb_build_array(
    jsonb_build_object(
      'op', 'delete', 'id', 'cloud-score-2', 'base_revision', 1
    ),
    jsonb_build_object(
      'op', 'upsert', 'id', 'cloud-score-51', 'title', '云同步测试51',
      'source', 'Q 1 2 3 4 | // 51',
      'created_at', base_time, 'updated_at', base_time, 'base_revision', 0
    )
  ));
  assert result->'results'->0->>'status' = 'unchanged';
  assert result->'results'->1->>'status' = 'applied';
  assert (result->>'used')::integer = 50;

  -- 移出使用 released 墓碑并释放额度；移出后可重新上传同名条目。
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'release', 'id', 'cloud-score-3', 'base_revision', 1
  )));
  assert result->'results'->0->>'status' = 'applied';
  assert result->'results'->0->>'tombstone' = 'released';
  assert (result->>'used')::integer = 49;
  snapshot := public.get_community_personal_scores('{}'::jsonb);
  assert exists (
    select 1 from jsonb_array_elements(snapshot->'tombstones') tomb
    where tomb->>'id' = 'cloud-score-3' and tomb->>'kind' = 'released'
  );
  assert exists (
    select 1 from jsonb_array_elements(snapshot->'tombstones') tomb
    where tomb->>'id' = 'cloud-score-2' and tomb->>'kind' = 'deleted'
  );

  -- known_hashes 命中时省略 source；其他条目仍返回完整 source。
  select entry->>'source_hash' into source_hash
    from jsonb_array_elements(snapshot->'scores') entry
   where entry->>'id' = 'cloud-score-4';
  assert source_hash ~ '^[0-9a-f]{64}$';
  snapshot := public.get_community_personal_scores(jsonb_build_object('cloud-score-4', source_hash));
  assert exists (
    select 1 from jsonb_array_elements(snapshot->'scores') entry
    where entry->>'id' = 'cloud-score-4' and entry->'source' = 'null'::jsonb
  );
  assert exists (
    select 1 from jsonb_array_elements(snapshot->'scores') entry
    where entry->>'id' = 'cloud-score-5' and entry->>'source' is not null
  );

  -- 非法条目按条返回 invalid，不影响同批其他条目。
  result := public.push_community_personal_scores(jsonb_build_array(
    jsonb_build_object('op', 'upsert', 'id', 'bad id', 'title', '坏 ID', 'source', '1',
      'created_at', base_time, 'updated_at', base_time, 'base_revision', 0),
    jsonb_build_object('op', 'upsert', 'id', 'cloud-score-52', 'title', '  ',
      'source', '1', 'created_at', base_time, 'updated_at', base_time, 'base_revision', 0),
    jsonb_build_object('op', 'unknown', 'id', 'cloud-score-53')
  ));
  assert result->'results'->0->>'status' = 'invalid';
  assert result->'results'->1->>'status' = 'invalid';
  assert result->'results'->2->>'status' = 'invalid';

  -- 用户隔离：用户 B 看不到 A 的曲谱。
  perform set_config('request.jwt.claim.sub', user_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_b)::text, true);
  snapshot := public.get_community_personal_scores('{}'::jsonb);
  assert (snapshot->>'used')::integer = 0;
  assert jsonb_array_length(snapshot->'scores') = 0;
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', 'user-b-score', 'title', '乙的曲谱',
    'source', 'Q 6 7 1 2 |', 'created_at', base_time, 'updated_at', base_time, 'base_revision', 0
  )));
  assert (result->>'used')::integer = 1;

  -- 未登录拒绝访问（通过清空 JWT 模拟）。
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}'::text, true);
  begin
    perform public.get_community_personal_scores('{}'::jsonb);
    raise exception 'expected authentication rejection';
  exception when sqlstate '42501' then null;
  end;

  -- 管理员修改上限：降低上限不删除已有云端曲谱，但阻止新增；更新已有仍允许。
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id)::text, true);
  result := public.admin_update_community_cloud_score_limit(user_a, 2);
  assert (result->>'cloud_score_limit')::integer = 2;
  assert (result->>'cloud_score_limit_custom')::boolean = true;
  assert (result->>'cloud_score_count')::integer = 49;
  assert (result->>'default_cloud_score_limit')::integer = 50;

  listing := public.admin_list_community_users('cloud_score_a', 20, 0);
  assert (listing->>'default_cloud_score_limit')::integer = 50;
  assert (listing->'rows'->0->>'cloud_score_limit')::integer = 2;
  assert (listing->'rows'->0->>'cloud_score_limit_custom')::boolean = true;
  assert (listing->'rows'->0->>'cloud_score_count')::integer = 49;

  perform set_config('request.jwt.claim.sub', user_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_a)::text, true);
  snapshot := public.get_community_personal_scores('{}'::jsonb);
  assert (snapshot->>'limit')::integer = 2;
  assert (snapshot->>'used')::integer = 49;
  assert (snapshot->>'over_limit')::boolean = true;
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', 'cloud-score-over-limit', 'title', '超限新谱',
    'source', 'Q 1 1 1 1 |', 'created_at', base_time, 'updated_at', base_time, 'base_revision', 0
  )));
  assert result->'results'->0->>'status' = 'quota_exceeded';
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'upsert', 'id', 'cloud-score-5', 'title', '超限仍可更新',
    'source', 'Q 1 3 5 1 |', 'created_at', base_time + 5, 'updated_at', base_time + 100, 'base_revision', 1
  )));
  assert result->'results'->0->>'status' = 'applied';
  result := public.push_community_personal_scores(jsonb_build_array(jsonb_build_object(
    'op', 'delete', 'id', 'cloud-score-6', 'base_revision', 1
  )));
  assert result->'results'->0->>'status' = 'applied';
  assert (result->>'used')::integer = 48;
  assert (result->>'over_limit')::boolean = true;

  -- 设为 0 时仍允许更新 / 删除已有条目，但禁止新增。
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id)::text, true);
  result := public.admin_update_community_cloud_score_limit(user_a, 0);
  assert (result->>'cloud_score_limit')::integer = 0;
  result := public.admin_update_community_cloud_score_limit(user_a, null);
  assert (result->>'cloud_score_limit')::integer = 50;
  assert (result->>'cloud_score_limit_custom')::boolean = false;
  assert (result->>'cloud_score_count')::integer = 48;

  -- 参数校验与权限校验。
  begin
    perform public.admin_update_community_cloud_score_limit(user_a, -1);
    raise exception 'expected invalid limit rejection';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.admin_update_community_cloud_score_limit(user_a, 1001);
    raise exception 'expected invalid limit rejection';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.admin_update_community_cloud_score_limit('00000000-0000-4000-8000-000000000099', 10);
    raise exception 'expected missing user rejection';
  exception when sqlstate 'P0002' then null;
  end;

  perform set_config('request.jwt.claim.sub', user_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_b)::text, true);
  begin
    perform public.admin_update_community_cloud_score_limit(user_a, 10);
    raise exception 'expected admin access rejection';
  exception when sqlstate '42501' then null;
  end;

  -- 删除社区账号级联清理云端曲谱、上限与墓碑。
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id)::text, true);
  assert public.admin_delete_community_user(user_b) = true;
end;
$$;

reset role;

do $$
begin
  assert not exists (
    select 1 from public.community_personal_scores s
    where s.user_id = '00000000-0000-4000-8000-0000000000c2'
  );
  assert not exists (
    select 1 from public.community_personal_score_limits l
    where l.user_id = '00000000-0000-4000-8000-0000000000c2'
  );
  assert not exists (
    select 1 from public.community_personal_score_tombstones t
    where t.user_id = '00000000-0000-4000-8000-0000000000c2'
  );
end;
$$;

rollback;
