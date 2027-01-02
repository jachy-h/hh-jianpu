-- 运营后台管理 RPC 回归测试；全部夹具在事务内回滚。
begin;

insert into public.community_invites (code_hash) values
  (repeat('a', 64)), (repeat('b', 64));

insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-0000000000a1', 'admin_test_a@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'admin_test_a', 'nickname', '后台测试甲', 'invite_hash', repeat('a', 64)))),
  ('00000000-0000-4000-8000-0000000000a2', 'admin_test_b@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'admin_test_b', 'nickname', '后台测试乙', 'invite_hash', repeat('b', 64))));

insert into product_analytics.maintainers (user_id)
values ('00000000-0000-4000-8000-0000000000a1');

insert into public.community_scores (owner_id, title, source, request_id)
values (
  '00000000-0000-4000-8000-0000000000a2',
  '后台测试曲谱',
  E'---\n标题：后台测试曲谱\n调号：C\n拍号：4/4\n---\n\nQ 1 2 3 4 |',
  '00000000-0000-4000-8000-0000000000c1'
);

set local role authenticated;

do $$
declare
  admin_id uuid := '00000000-0000-4000-8000-0000000000a1';
  member_id uuid := '00000000-0000-4000-8000-0000000000a2';
  score_id uuid;
  example jsonb;
  created jsonb;
  new_score_id text;
  listing jsonb;
begin
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id)::text, true);

  -- 管理员身份与用户列表
  assert public.admin_me()->>'username' = 'admin_test_a';
  listing := public.admin_list_community_users('', 20, 0);
  assert (listing->>'total')::integer >= 2;
  assert exists (
    select 1 from jsonb_array_elements(listing->'rows') item
    where item->>'username' = 'admin_test_b' and (item->>'is_admin')::boolean = false
      and item->>'email' = 'admin_test_b@community.hh-jianpu.invalid'
  );
  listing := public.admin_list_community_users('admin_test_a@community', 20, 0);
  assert (listing->>'total')::integer = 1
    and (listing->'rows'->0->>'username') = 'admin_test_a';

  -- 修改昵称与重复昵称校验
  assert public.admin_update_community_nickname(member_id, ' 新后台昵称 ')->>'nickname' = '新后台昵称';
  begin
    perform public.admin_update_community_nickname(member_id, '后台测试甲');
    raise exception 'expected unique nickname failure';
  exception when unique_violation then null;
  end;

  -- 社区曲谱列表、源码、精选、隐藏与恢复
  select id into score_id from public.community_scores where title = '后台测试曲谱';
  listing := public.admin_list_community_scores('后台测试', 20, 0);
  assert (listing->>'total')::integer = 1;
  assert listing->'rows'->0->>'featured_at' is null;
  assert public.admin_get_community_score(score_id)->>'source' like '%Q 1 2 3 4%';
  assert public.admin_get_community_score(score_id)->>'featured_at' is null;
  assert (select f.is_featured from public.community_score_feed f where f.id = score_id) is false;

  -- 设为精选：后台列表、详情与公开视图同步生效
  assert public.admin_set_community_score_featured(score_id, true)->>'featured_at' is not null;
  assert public.admin_get_community_score(score_id)->>'featured_at' is not null;
  listing := public.admin_list_community_scores('后台测试', 20, 0);
  assert listing->'rows'->0->>'featured_at' is not null;
  assert (select f.is_featured from public.community_score_feed f where f.id = score_id) is true;

  -- 隐藏时清空精选；已隐藏曲谱不能设为精选
  assert public.admin_set_community_score_hidden(score_id, true, '测试隐藏')->>'hidden_reason' = '测试隐藏';
  assert public.admin_get_community_score(score_id)->>'hidden_at' is not null;
  assert public.admin_get_community_score(score_id)->>'featured_at' is null;
  assert not exists (select 1 from public.community_score_feed f where f.id = score_id);
  begin
    perform public.admin_set_community_score_featured(score_id, true);
    raise exception 'expected hidden featured rejection';
  exception when sqlstate '22023' then null;
  end;
  assert public.admin_set_community_score_hidden(score_id, false, null)->>'hidden_at' is null;
  assert public.admin_get_community_score(score_id)->>'featured_at' is null;

  -- 恢复后可重新设为精选并取消
  assert public.admin_set_community_score_featured(score_id, true)->>'featured_at' is not null;
  assert public.admin_set_community_score_featured(score_id, false)->>'featured_at' is null;
  assert public.admin_get_community_score(score_id)->>'featured_at' is null;
  assert (select f.is_featured from public.community_score_feed f where f.id = score_id) is false;

  -- 示例曲谱公开读取与后台 CRUD
  assert jsonb_array_length(public.get_public_example_scores()) >= 12;
  assert public.get_public_example_scores() @> '[{"score_id": "l_myd0bo6gbz3n", "name": "常用语法示例"}]'::jsonb;
  assert not exists (
    select 1 from jsonb_array_elements(public.get_public_example_scores()) item
    where item->>'score_id' in (
      'l_mxpsrp0ttoie', 'l_mxpsrp0t0swy', 'l_mxpsrp0tx50l',
      'l_mxpsrp0tqtc4', 'l_mxpsrp0t352i', 'l_mxpsrp0tzit2'
    )
  );
  created := public.admin_create_example_score('后台新增示例', '测试署名', E'---\n标题：后台新增示例\n---\n\nQ 1 2 3 4 |', 999, true);
  new_score_id := created->>'score_id';
  assert new_score_id ~ '^l_[0-9a-z]{12}$';
  assert public.admin_list_example_scores() @> jsonb_build_array(created);
  assert public.admin_update_example_score(new_score_id, '后台修改示例', '', E'---\n标题：后台修改示例\n---\n\nQ 5 6 7 1 |', 998, false)->>'enabled' = 'false';
  assert public.get_public_example_scores() @> '[]'::jsonb;
  assert not exists (
    select 1 from jsonb_array_elements(public.get_public_example_scores()) item
    where item->>'score_id' = new_score_id
  );
  assert public.admin_delete_example_score(new_score_id) = true;

  -- 普通社区用户不能访问后台 RPC
  perform set_config('request.jwt.claim.sub', member_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', member_id)::text, true);
  begin
    perform public.admin_me();
    raise exception 'expected admin access rejection';
  exception when sqlstate '42501' then null;
  end;
  begin
    perform public.admin_list_community_users('', 20, 0);
    raise exception 'expected admin access rejection';
  exception when sqlstate '42501' then null;
  end;
  begin
    perform public.admin_set_community_score_featured(score_id, true);
    raise exception 'expected admin access rejection';
  exception when sqlstate '42501' then null;
  end;

  -- 切回管理员：白名单增删与自我保护
  perform set_config('request.jwt.claim.sub', admin_id::text, true);
  perform set_config('request.jwt.claims', jsonb_build_object('sub', admin_id)::text, true);
  assert public.admin_add_maintainer('admin_test_b')->>'username' = 'admin_test_b';
  assert exists (
    select 1 from jsonb_array_elements(public.admin_list_community_users('admin_test_b', 20, 0)->'rows') item
    where item->>'username' = 'admin_test_b' and (item->>'is_admin')::boolean = true
  );
  assert public.admin_remove_maintainer(member_id) = true;
  begin
    perform public.admin_remove_maintainer(admin_id);
    raise exception 'expected self remove rejection';
  exception when sqlstate '22023' then null;
  end;

  -- 删除曲谱与用户，以及当前管理员自我保护
  assert public.admin_delete_community_score(score_id) = true;
  assert not exists (select 1 from public.community_scores where id = score_id);
  assert public.admin_delete_community_user(member_id) = true;
  assert jsonb_array_length(public.admin_list_community_users('admin_test_b', 20, 0)->'rows') = 0;
  begin
    perform public.admin_delete_community_user(admin_id);
    raise exception 'expected self delete rejection';
  exception when sqlstate '22023' then null;
  end;
end;
$$;

reset role;
rollback;
