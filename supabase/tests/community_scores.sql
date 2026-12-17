-- Run after both migrations in a test project. The test data is rolled back.
begin;

insert into public.community_invites (code_hash) values (repeat('1', 64)), (repeat('2', 64));
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-000000000001', 'publish_test_one@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'publish_test_one', 'nickname', '发布测试一', 'invite_hash', repeat('1', 64)))),
  ('00000000-0000-4000-8000-000000000002', 'publish_test_two@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'publish_test_two', 'nickname', '发布测试二', 'invite_hash', repeat('2', 64))));

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000001"}', true);

do $$
declare
  result jsonb;
  score_id uuid;
  original_name text := '社区测试 AbC ' || gen_random_uuid()::text;
  first_request uuid := gen_random_uuid();
  overwrite_request uuid := gen_random_uuid();
begin
  result := public.publish_community_score(original_name, 'Q 1 2 3 4 |', first_request);
  assert result->>'status' = 'published' and result->>'version' = '1';
  assert result->>'short_id' ~ '^c_[0-9a-z]{12,}$';
  score_id := (result->>'id')::uuid;

  result := public.publish_community_score(original_name, 'Q 1 2 3 4 |', first_request);
  assert result->>'status' = 'published' and (result->>'id')::uuid = score_id;
  assert result->>'short_id' = (select short_id from public.community_scores where id = score_id);

  result := public.publish_community_score('  ' || lower(original_name) || '  ', 'Q 4 3 2 1 |', gen_random_uuid());
  assert result->>'status' = 'conflict' and (result->>'can_overwrite')::boolean;

  result := public.publish_community_score(original_name, 'Q 4 3 2 1 |', overwrite_request, score_id, 1);
  assert result->>'status' = 'published' and result->>'version' = '2';
  assert result->>'short_id' = (select short_id from public.community_scores where id = score_id);

  result := public.publish_community_score(original_name, 'Q 4 3 2 1 |', overwrite_request, score_id, 1);
  assert result->>'status' = 'published' and result->>'version' = '2';

  result := public.publish_community_score(original_name, 'Q 1 1 1 1 |', gen_random_uuid(), score_id, 1);
  assert result->>'status' = 'conflict' and result->>'version' = '2';

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000002', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000002"}', true);

  result := public.publish_community_score(original_name, 'Q 1 1 1 1 |', gen_random_uuid(), score_id, 2);
  assert result->>'status' = 'conflict' and not (result->>'can_overwrite')::boolean;
  assert (select source from public.community_scores where id = score_id) = 'Q 4 3 2 1 |';

  result := public.publish_community_score(original_name || ' 合奏版', 'Q 1 1 1 1 |', gen_random_uuid());
  assert result->>'status' = 'published' and (result->>'id')::uuid <> score_id;
  assert result->>'short_id' <> (select short_id from public.community_scores where id = score_id);

  begin
    update public.community_scores set source = 'Q 1 1 1 1 |' where id = score_id;
    raise exception 'Expected UPDATE to be denied';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

set local role anon;

do $$
begin
  assert exists (select id, title, source, version, updated_at from public.community_scores);
  assert exists (select short_id from public.community_score_feed where short_id ~ '^c_[0-9a-z]{12,}$');
  begin
    perform owner_id from public.community_scores;
    raise exception 'Expected owner_id read to be denied';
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
