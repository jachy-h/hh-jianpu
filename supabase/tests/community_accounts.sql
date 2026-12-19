-- Run after all migrations in a test project. All fixtures are rolled back.
begin;

insert into public.community_invites (code_hash, revoked_at)
values (repeat('a', 64), null), (repeat('b', 64), null), (repeat('c', 64), now()),
  (repeat('d', 64), null);

do $$
declare
  first_user uuid := '00000000-0000-4000-8000-000000000031';
begin
  insert into auth.users (id, email)
    values (first_user, 'first_test@community.hh-jianpu.invalid');
  update auth.users set raw_app_meta_data = jsonb_build_object('community_registration', jsonb_build_object(
    'username', 'first_test', 'nickname', '第一位', 'invite_hash', repeat('a', 64))) where id = first_user;
  update auth.users set raw_app_meta_data = raw_app_meta_data || '{"provider":"email"}' where id = first_user;
  assert exists (select 1 from public.community_profiles where user_id = first_user and username = 'first_test');
  assert (select used_at is not null from public.community_invites where code_hash = repeat('a', 64));

  begin
    insert into auth.users (id, email, raw_app_meta_data)
    values ('00000000-0000-4000-8000-000000000032', 'second_test@community.hh-jianpu.invalid',
      jsonb_build_object('community_registration', jsonb_build_object(
        'username', 'second_test', 'nickname', '第二位', 'invite_hash', repeat('a', 64))));
    raise exception 'A used invite cannot create an account';
  exception when raise_exception then
    if sqlerrm <> 'Invalid or used community invite' then raise; end if;
  end;

  begin
    insert into auth.users (id, email, raw_app_meta_data)
    values ('00000000-0000-4000-8000-000000000032', 'second_test@community.hh-jianpu.invalid',
      jsonb_build_object('community_registration', jsonb_build_object(
        'username', 'second_test', 'nickname', '第二位', 'invite_hash', repeat('c', 64))));
    raise exception 'A revoked invite cannot create an account';
  exception when raise_exception then
    if sqlerrm <> 'Invalid or used community invite' then raise; end if;
  end;

  begin
    insert into auth.users (id, email, raw_app_meta_data)
    values ('00000000-0000-4000-8000-000000000032', 'second_test@community.hh-jianpu.invalid',
      jsonb_build_object('community_registration', jsonb_build_object(
        'username', 'second_test', 'nickname', repeat('长', 33), 'invite_hash', repeat('b', 64))));
    raise exception 'An invalid profile cannot consume an invite';
  exception when check_violation then
    null;
  end;
  assert (select used_at is null from public.community_invites where code_hash = repeat('b', 64));
  assert not exists (select 1 from auth.users where id = '00000000-0000-4000-8000-000000000032');

  insert into auth.users (id, email, raw_app_meta_data)
  values ('00000000-0000-4000-8000-000000000032', 'second_test@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'second_test', 'invite_hash', repeat('b', 64))));
  assert (select nickname from public.community_profiles where user_id = '00000000-0000-4000-8000-000000000032')
    = 'second_test';
  insert into auth.users (id) values ('00000000-0000-4000-8000-000000000033');
end;
$$;

set local role authenticated;

do $$
declare
  score_title text := '受邀曲谱 ' || gen_random_uuid()::text;
  score_id uuid;
  result jsonb;
begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000033', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000033"}', true);
  assert public.get_community_profile() is null;
  begin
    perform public.publish_community_score(score_title, 'Q 1 2 3 4 |', gen_random_uuid());
    raise exception 'An account without a community profile cannot publish';
  exception when insufficient_privilege then
    null;
  end;

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000031', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000031"}', true);
  assert public.get_community_profile() = '第一位';
  result := public.publish_community_score(score_title, 'Q 1 2 3 4 |', gen_random_uuid());
  assert result->>'status' = 'published' and result->>'version' = '1';
  score_id := (result->>'id')::uuid;
  assert public.update_community_nickname(' 新昵称 ') = '新昵称';
  -- 公开视图展示分享人昵称，公开时间只保留北京日期。
  assert (select nickname from public.community_score_feed where id = score_id) = '新昵称';
  assert (select updated_at from public.community_score_feed where id = score_id) ~ '^\d{4}-\d{2}-\d{2}$';
  assert (select created_at from public.community_score_feed where id = score_id) ~ '^\d{4}-\d{2}-\d{2}$';

  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000032', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000032"}', true);
  assert public.get_community_profile() = 'second_test';
  -- 已发布曲谱不可覆盖；源码不同时沿用同名也会作为新曲谱发布。
  result := public.publish_community_score(score_title, 'Q 4 3 2 1 |', gen_random_uuid());
  assert result->>'status' = 'published' and result->>'version' = '1';
  assert (result->>'id')::uuid <> score_id;
  begin
    perform public.publish_community_score(score_title, 'Q 1 1 1 1 |', gen_random_uuid(), score_id, 1);
    raise exception 'Published scores must be immutable';
  exception when invalid_parameter_value then
    null;
  end;
  assert (select source from public.community_scores where id = score_id) = 'Q 1 2 3 4 |';
end;
$$;

set local role anon;
do $$
begin
  assert exists (select id from public.community_score_feed where id is not null and nickname is not null);
  assert exists (select nickname from public.community_score_feed where nickname is not null);
  assert exists (select short_id from public.community_score_feed where short_id ~ '^c_[0-9a-z]{12,}$');
  begin
    perform code_hash from public.community_invites;
    raise exception 'Invite hashes must remain private';
  exception when insufficient_privilege then
    null;
  end;

  assert (select available from public.community_invite_availability(array[repeat('d', 64)])
    where code_hash = repeat('d', 64));
  assert (select available from public.community_invite_availability(array[upper(repeat('d', 64))])
    where code_hash = repeat('d', 64));
  assert not (select available from public.community_invite_availability(array[repeat('a', 64)])
    where code_hash = repeat('a', 64));
  assert not (select available from public.community_invite_availability(array[repeat('c', 64)])
    where code_hash = repeat('c', 64));
  assert not (select available from public.community_invite_availability(array[repeat('e', 64)])
    where code_hash = repeat('e', 64));
  assert not exists (select 1 from public.community_invite_availability(array['not-a-hash']));
  begin
    perform public.community_invite_availability(array_fill(repeat('f', 64)::text, array[21]));
    raise exception 'Oversized invite hash batches must be rejected';
  exception when invalid_parameter_value then
    null;
  end;
end;
$$;

rollback;
