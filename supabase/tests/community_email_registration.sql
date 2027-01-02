-- 社区邮箱直接注册、限流与管理后台邮箱回归；全部夹具在事务内回滚。
begin;

do $$
declare
  email_user uuid := '00000000-0000-4000-8000-0000000000e1';
  bad_user uuid := '00000000-0000-4000-8000-0000000000e2';
  missing_method_user uuid := '00000000-0000-4000-8000-0000000000e3';
  legacy_user uuid := '00000000-0000-4000-8000-0000000000e4';
begin
  insert into auth.users (id, email, raw_app_meta_data)
  values (
    email_user,
    'Email_User@Example.com',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'u_email_test', 'nickname', '邮箱测试', 'method', 'email'))
  );
  assert exists (
    select 1 from public.community_profiles
    where user_id = email_user and username = 'u_email_test' and nickname = '邮箱测试'
  );

  begin
    insert into auth.users (id, email, raw_app_meta_data)
    values (
      bad_user,
      'synthetic_user@community.hh-jianpu.invalid',
      jsonb_build_object('community_registration', jsonb_build_object(
        'username', 'u_bad_test', 'nickname', '合成邮箱', 'method', 'email'))
    );
    raise exception 'Synthetic email must not register without invite';
  exception when raise_exception then
    if sqlerrm <> 'Invalid community account' then raise; end if;
  end;
  assert not exists (select 1 from public.community_profiles where user_id = bad_user);

  begin
    insert into auth.users (id, email, raw_app_meta_data)
    values (
      missing_method_user,
      'method_user@example.com',
      jsonb_build_object('community_registration', jsonb_build_object(
        'username', 'u_method_test', 'nickname', '缺少方式'))
    );
    raise exception 'Email registration requires method';
  exception when raise_exception then
    if sqlerrm <> 'Invalid community account' then raise; end if;
  end;

  -- 旧邀请分支在过渡期仍可使用。
  insert into public.community_invites (code_hash) values (repeat('f', 64));
  insert into auth.users (id, email, raw_app_meta_data)
  values (
    legacy_user,
    'legacy_email_test@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'legacy_email_test', 'nickname', '旧邀请测试', 'invite_hash', repeat('f', 64)))
  );
  assert exists (select 1 from public.community_profiles where user_id = legacy_user);
  assert (select used_at is not null from public.community_invites where code_hash = repeat('f', 64));

  -- 限流计数按窗口递增并在超过上限后拒绝。
  assert public.consume_community_auth_rate_limit(
    'register_ip', repeat('a', 64), '2027-01-10T00:00:00Z', 2
  );
  assert public.consume_community_auth_rate_limit(
    'register_ip', repeat('a', 64), '2027-01-10T00:00:00Z', 2
  );
  assert not public.consume_community_auth_rate_limit(
    'register_ip', repeat('a', 64), '2027-01-10T00:00:00Z', 2
  );
  assert (select count from public.community_auth_rate_limits
    where scope = 'register_ip' and key_hash = repeat('a', 64)) = 3;
end;
$$;

set local role anon;
do $$
begin
  begin
    perform public.consume_community_auth_rate_limit(
      'register_ip', repeat('a', 64), '2027-01-10T00:00:00Z', 2
    );
    raise exception 'Anonymous callers must not consume rate limits';
  exception when insufficient_privilege then
    null;
  end;
  begin
    perform scope from public.community_auth_rate_limits;
    raise exception 'Rate limit table must remain private';
  exception when insufficient_privilege then
    null;
  end;
end;
$$;

rollback;
