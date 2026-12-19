-- Run after all migrations in a test project. All fixtures are rolled back.
begin;

do $$
begin
  assert to_regprocedure('public.update_community_avatar(text)') is null;
  assert not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'community_profiles' and column_name = 'avatar_key'
  );
end;
$$;

insert into public.community_invites (code_hash) values (repeat('6', 64));
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-000000000081', 'avatar_test_one@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'avatar_test_one', 'nickname', '头像测试一', 'invite_hash', repeat('6', 64))));
insert into auth.users (id) values ('00000000-0000-4000-8000-000000000082');

set local role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000081', true);
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000081"}', true);

do $$
declare
  profile jsonb;
begin
  profile := public.get_community_account_profile();
  assert profile->>'nickname' = '头像测试一';
  assert profile->'avatar_url' = 'null'::jsonb;
  assert not (profile ? 'avatar_key');
  assert public.get_community_profile() = '头像测试一';

  assert public.update_community_avatar_url(
    'https://images.xxapi.cn/images/head/5379702217.jpg'
  ) = 'https://images.xxapi.cn/images/head/5379702217.jpg';
  profile := public.get_community_account_profile();
  assert profile->>'nickname' = '头像测试一';
  assert profile->>'avatar_url' = 'https://images.xxapi.cn/images/head/5379702217.jpg';
  assert not (profile ? 'avatar_key');

  assert public.update_community_nickname(' 新头像昵称 ') = '新头像昵称';
  profile := public.get_community_account_profile();
  assert profile->>'nickname' = '新头像昵称';
  assert profile->>'avatar_url' = 'https://images.xxapi.cn/images/head/5379702217.jpg';
  assert public.get_community_profile() = '新头像昵称';

  assert public.update_community_avatar_url(
    'https://images.xxapi.cn/images/head/2726174921.png'
  ) = 'https://images.xxapi.cn/images/head/2726174921.png';
  assert public.get_community_account_profile()->>'avatar_url'
    = 'https://images.xxapi.cn/images/head/2726174921.png';

  begin
    perform public.update_community_avatar_url(null);
    raise exception 'Null avatar url must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_community_avatar_url('');
    raise exception 'Empty avatar url must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_community_avatar_url('http://images.xxapi.cn/images/head/1.jpg');
    raise exception 'Non-https avatar url must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_community_avatar_url('https://evil.example/images/head/1.jpg');
    raise exception 'Foreign host avatar url must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_community_avatar_url('https://images.xxapi.cn/images/head/../evil.jpg');
    raise exception 'Traversal avatar url must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_community_avatar_url('https://images.xxapi.cn/images/head/1.svg');
    raise exception 'Unsupported image extension must be rejected';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.update_community_avatar_url(E'https://images.xxapi.cn/images/head/1.jpg\n');
    raise exception 'Avatar url with newline must be rejected';
  exception when invalid_parameter_value then null;
  end;
  assert public.get_community_account_profile()->>'avatar_url'
    = 'https://images.xxapi.cn/images/head/2726174921.png';

  begin
    perform nickname from public.community_profiles;
    raise exception 'Profiles table must not be directly readable';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.community_profiles set avatar_url = 'https://images.xxapi.cn/images/head/1.jpg';
    raise exception 'Profiles table must not be directly writable';
  exception when insufficient_privilege then null;
  end;

  -- 没有社区资料的账号不能读取或更新头像。
  perform set_config('request.jwt.claim.sub', '00000000-0000-4000-8000-000000000082', true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-000000000082"}', true);
  begin
    perform public.get_community_account_profile();
    raise exception 'Account without profile must not read account profile';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_community_avatar_url('https://images.xxapi.cn/images/head/1.jpg');
    raise exception 'Account without profile must not update avatar url';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

do $$
begin
  assert exists (
    select 1 from public.community_profiles
    where user_id = '00000000-0000-4000-8000-000000000081'
      and nickname = '新头像昵称'
      and avatar_url = 'https://images.xxapi.cn/images/head/2726174921.png'
  );
end;
$$;

set local role anon;

do $$
begin
  begin
    perform public.get_community_account_profile();
    raise exception 'Anonymous users must not read account profile';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.update_community_avatar_url('https://images.xxapi.cn/images/head/1.jpg');
    raise exception 'Anonymous users must not update avatar url';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.community_profiles;
    raise exception 'Anonymous users must not read profiles table';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
