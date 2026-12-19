-- Run after all migrations in a test project. All fixtures are rolled back.
begin;

insert into public.community_invites (code_hash) values
  (repeat('e', 64)), (repeat('f', 64));

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-0000000000e1', 'nickname_check_a@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'nickname_check_a', 'nickname', '昵称校验甲', 'invite_hash', repeat('e', 64)))),
  ('00000000-0000-4000-8000-0000000000e2', 'nickname_check_b@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'nickname_check_b', 'nickname', '昵称校验乙', 'invite_hash', repeat('f', 64))));

set local role authenticated;

do $$
declare
  user_a uuid := '00000000-0000-4000-8000-0000000000e1';
  user_b uuid := '00000000-0000-4000-8000-0000000000e2';
  long_nickname text := repeat('长', 32);
begin
  perform set_config('request.jwt.claim.sub', user_a::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_a)::text, true);

  -- 合法昵称去除首尾空白后保存成功。
  assert public.update_community_nickname(' 新校验昵称 ') = '新校验昵称';
  assert public.get_community_profile() = '新校验昵称';

  -- 允许把本人昵称改成仅大小写不同的写法，不会与自己的旧索引冲突。
  assert public.update_community_nickname('NickCheck') = 'NickCheck';
  assert public.update_community_nickname('nickcheck') = 'nickcheck';

  -- 32 个字符可保存，33 个字符拒绝。
  assert public.update_community_nickname(long_nickname) = long_nickname;
  begin
    perform public.update_community_nickname(repeat('长', 33));
    raise exception 'A 33-character nickname must be rejected';
  exception when sqlstate '22023' then null;
  end;

  -- 空、纯空白、换行、控制字符与行分隔符均拒绝。
  begin
    perform public.update_community_nickname('');
    raise exception 'An empty nickname must be rejected';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.update_community_nickname('   ');
    raise exception 'A whitespace-only nickname must be rejected';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.update_community_nickname('昵称' || chr(10) || '换行');
    raise exception 'A nickname containing a newline must be rejected';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.update_community_nickname('昵称' || chr(7));
    raise exception 'A nickname containing a control character must be rejected';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.update_community_nickname('昵称' || chr(8232));
    raise exception 'A nickname containing U+2028 must be rejected';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.update_community_nickname('昵称' || chr(8233));
    raise exception 'A nickname containing U+2029 must be rejected';
  exception when sqlstate '22023' then null;
  end;
  assert public.get_community_profile() = long_nickname;

  -- 与其他账号昵称重复（忽略大小写与首尾空白）时拒绝。
  perform public.update_community_nickname('NickCheck');
  perform set_config('request.jwt.claim.sub', user_b::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', user_b)::text, true);
  begin
    perform public.update_community_nickname('nickcheck');
    raise exception 'A case-insensitive duplicate nickname must be rejected';
  exception when sqlstate '23505' then null;
  end;
  begin
    perform public.update_community_nickname('  NickCheck  ');
    raise exception 'A whitespace-trimmed duplicate nickname must be rejected';
  exception when sqlstate '23505' then null;
  end;
  assert public.get_community_profile() = '昵称校验乙';

  -- 乙使用未被占用的昵称仍可保存。
  assert public.update_community_nickname('昵称校验乙新') = '昵称校验乙新';

  -- 未登录或没有社区账号资料时拒绝。
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);
  begin
    perform public.update_community_nickname('无账号昵称');
    raise exception 'An unauthenticated update must be rejected';
  exception when sqlstate '42501' then null;
  end;

  -- 底表仍不可直接读写。
  begin
    perform nickname from public.community_profiles;
    raise exception 'Community profiles table must not be directly readable';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.community_profiles set nickname = '直接修改';
    raise exception 'Community profiles table must not be directly writable';
  exception when insufficient_privilege then null;
  end;
end;
$$;

reset role;

rollback;
