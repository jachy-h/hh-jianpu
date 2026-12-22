-- Run after the migrations in a test database. All fixtures are rolled back.
begin;

insert into public.community_invites (code_hash) values (repeat('a', 64)), (repeat('b', 64));
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-0000000000f1', 'personal_practice_a@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'personal_practice_a', 'nickname', '个人练习甲', 'invite_hash', repeat('a', 64)))),
  ('00000000-0000-4000-8000-0000000000f2', 'personal_practice_b@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'personal_practice_b', 'nickname', '个人练习乙', 'invite_hash', repeat('b', 64))));

insert into public.community_scores (id, owner_id, title, source, request_id) values (
  '00000000-0000-4000-8000-0000000001f1', '00000000-0000-4000-8000-0000000000f1',
  '个人练习测试曲', 'Q 1 3 5 3 |', gen_random_uuid()
);

-- 仅剩归属、没有公开字段和值的历史行由服务端/旧触发器留下。
insert into public.community_practice_events (id, user_id)
  values ('ownership-only', '00000000-0000-4000-8000-0000000000f1');

set local role authenticated;

do $$
declare
  account_a constant uuid := '00000000-0000-4000-8000-0000000000f1';
  account_b constant uuid := '00000000-0000-4000-8000-0000000000f2';
  device_a constant uuid := '00000000-0000-4000-8000-0000000002f1';
  device_b constant uuid := '00000000-0000-4000-8000-0000000002f2';
  score_a constant uuid := '00000000-0000-4000-8000-0000000001f1';
  today date := (now() at time zone 'UTC')::date;
  yesterday date := today - 1;
  event_at timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  yesterday_at timestamptz := (yesterday::timestamp at time zone 'UTC');
  public_event jsonb := jsonb_build_object('id', 'personal-public-event', 'date', yesterday,
    'practiced_at', yesterday_at, 'duration_seconds', 10, 'score_id', score_a);
  e1 jsonb := jsonb_build_object('id', 'personal-event-1', 'date', today,
    'practiced_at', event_at, 'duration_seconds', 30);
  e2 jsonb := jsonb_build_object('id', 'personal-event-2', 'date', today,
    'practiced_at', event_at, 'duration_seconds', 20);
  legacy_day jsonb := jsonb_build_object('date', today, 'practice_count', 2, 'duration_seconds', null);
  result jsonb;
  page jsonb;
  total_items integer := 0;
  cursor_value bigint := 0;
  revision_before bigint;
  revision_after bigint;
  matched_count integer;
begin
  perform set_config('request.jwt.claim.sub', account_a::text, true);

  -- 先写入公开社区事件，模拟旧客户端留下的有效历史。
  perform public.sync_community_practice_events(account_a, device_a, jsonb_build_array(public_event), '[]', null);

  -- 首次个人同步：迁移公开事件、写入本机会话与旧版每日次数。
  result := public.sync_community_personal_practice(
    account_a,
    jsonb_build_array(e1, e2, jsonb_build_object('id', 'personal-public-event', 'date', today,
      'practiced_at', event_at, 'duration_seconds', 50)),
    jsonb_build_array(legacy_day)
  );
  if not exists (
       select 1 from jsonb_array_elements_text(result->'accepted_ids') ids(value)
        where ids.value in ('personal-event-1', 'personal-event-2', 'personal-public-event')
     )
     or (select count(*) from jsonb_array_elements_text(result->'accepted_ids')) <> 3
     or (result->>'conflicted_count')::integer <> 0 then
    raise exception 'First personal sync should accept all three events: %', result;
  end if;

  -- 同一 ID 重发不增计，首次日期固定，时长只增不减；旧版每日次数取最大值。
  result := public.sync_community_personal_practice(
    account_a,
    jsonb_build_array(
      jsonb_build_object('id', 'personal-event-1', 'date', yesterday,
        'practiced_at', yesterday_at, 'duration_seconds', 20),
      jsonb_build_object('id', 'personal-public-event', 'date', today,
        'practiced_at', event_at, 'duration_seconds', 40)
    ),
    jsonb_build_array(jsonb_build_object('date', today, 'practice_count', 5, 'duration_seconds', null))
  );
  if (result->>'conflicted_count')::integer <> 0 then
    raise exception 'Resend should not conflict with the same account: %', result;
  end if;

  result := public.sync_community_personal_practice(
    account_a,
    jsonb_build_array(jsonb_build_object('id', 'personal-event-1', 'date', yesterday,
      'practiced_at', yesterday_at, 'duration_seconds', 75)),
    '[]'
  );

  -- 关闭公开统计不能清空私有历史，关闭期间仍可写入个人记录。
  result := public.sync_community_practice_events(account_a, device_a, '[]', '[]', false);
  result := public.sync_community_personal_practice(
    account_a,
    jsonb_build_array(jsonb_build_object('id', 'personal-event-private', 'date', today,
      'practiced_at', event_at, 'duration_seconds', 15)),
    '[]'
  );
  if not exists (
       select 1 from jsonb_array_elements_text(result->'accepted_ids') ids(value)
        where ids.value = 'personal-event-private'
     ) then
    raise exception 'Personal sync should still work while public sharing is off: %', result;
  end if;

  -- 分页读取按修订号返回全部个人事件与旧版每日次数，游标单调推进。
  page := public.get_community_personal_practice(account_a, 0, 1);
  if jsonb_array_length(page->'events') + jsonb_array_length(page->'legacy_days') <> 1
     or not (page->>'has_more')::boolean then
    raise exception 'First personal page should contain one item and have more: %', page;
  end if;
  cursor_value := (page->>'cursor')::bigint;
  total_items := 1;
  while (page->>'has_more')::boolean loop
    page := public.get_community_personal_practice(account_a, cursor_value, 1);
    cursor_value := (page->>'cursor')::bigint;
    total_items := total_items + jsonb_array_length(page->'events') + jsonb_array_length(page->'legacy_days');
    if total_items > 20 then raise exception 'Personal pagination did not terminate'; end if;
  end loop;
  if total_items <> 5 then
    raise exception 'Expected 4 events + 1 legacy day, got %', total_items;
  end if;

  -- 检查日期与时长合并规则：personal-event-1 保留今天且时长 75，
  -- personal-public-event 保留服务端昨天且时长 50，legacy 保留 5。
  select count(*) into matched_count
    from jsonb_array_elements(public.get_community_personal_practice(account_a, 0, 100)->'events') item
   where item->>'id' = 'personal-event-1'
     and item->>'practice_date' = today::text
     and (item->>'duration_seconds')::integer = 75;
  if matched_count <> 1 then raise exception 'Event 1 should keep first date and max duration'; end if;
  select count(*) into matched_count
    from jsonb_array_elements(public.get_community_personal_practice(account_a, 0, 100)->'events') item
   where item->>'id' = 'personal-public-event'
     and item->>'practice_date' = yesterday::text
     and (item->>'duration_seconds')::integer = 50;
  if matched_count <> 1 then raise exception 'Migrated public event should keep server date and max duration'; end if;
  select count(*) into matched_count
    from jsonb_array_elements(public.get_community_personal_practice(account_a, 0, 100)->'legacy_days') item
   where item->>'practice_date' = today::text
     and (item->>'practice_count')::integer = 5
     and item->'duration_seconds' = 'null'::jsonb;
  if matched_count <> 1 then raise exception 'Legacy day should keep max count and unknown duration'; end if;

  -- 只有归属、没有公开字段的行不能恢复内容，也不会进入公开统计。
  result := public.sync_community_personal_practice(account_a, '[]', '[]');
  page := public.get_community_personal_practice(account_a, 0, 100);
  if exists (
    select 1 from jsonb_array_elements(page->'events') item where item->>'id' = 'ownership-only'
  ) then
    raise exception 'Ownership-only event must not be restored as personal practice';
  end if;
  result := public.sync_community_practice_events(account_a, device_a, '[]', '[]', true);
  if (result->>'practice_count')::integer <> 0 then
    raise exception 'Private data or ownership-only rows must not leak into public summary: %', result;
  end if;

  -- 账号 B 不能读取或写入 A 的个人数据，也不能改绑已归属 ID。
  perform set_config('request.jwt.claim.sub', account_b::text, true);
  begin
    perform public.get_community_personal_practice(account_a, 0, 10);
    raise exception 'Cross-account personal read should fail';
  exception when insufficient_privilege then null;
  end;
  result := public.sync_community_personal_practice(
    account_b,
    jsonb_build_array(jsonb_build_object('id', 'personal-event-1', 'date', today,
      'practiced_at', event_at, 'duration_seconds', 99)),
    '[]'
  );
  if not exists (
       select 1 from jsonb_array_elements_text(result->'conflicted_ids') ids(value)
        where ids.value = 'personal-event-1'
     )
     or (select count(*) from jsonb_array_elements_text(result->'conflicted_ids')) <> 1
     or (result->>'conflicted_count')::integer <> 1
     or not (result->'accepted_ids' = '[]'::jsonb) then
    raise exception 'Other account should get a conflict without moving ownership: %', result;
  end if;
  page := public.get_community_personal_practice(account_b, 0, 100);
  if page->'events' <> '[]'::jsonb or page->'legacy_days' <> '[]'::jsonb then
    raise exception 'Account B should not see account A personal history: %', page;
  end if;
  begin
    perform public.sync_community_personal_practice(
      account_a,
      jsonb_build_array(e1),
      '[]'
    );
    raise exception 'Expired account id payload should fail';
  exception when insufficient_privilege then null;
  end;

  -- 客户端不能直接读取私有表。
  begin
    perform 1 from public.community_personal_practice_events limit 1;
    raise exception 'Direct table access must be revoked';
  exception when insufficient_privilege then null;
  end;

  -- 修订号只在本账号写入变化时递增，重复提交不产生重复条目。
  perform set_config('request.jwt.claim.sub', account_a::text, true);
  page := public.get_community_personal_practice(account_a, 0, 100);
  revision_before := (page->>'cursor')::bigint;
  perform public.sync_community_personal_practice(
    account_a,
    jsonb_build_array(jsonb_build_object('id', 'personal-event-1', 'date', yesterday,
      'practiced_at', yesterday_at, 'duration_seconds', 30)),
    '[]'
  );
  page := public.get_community_personal_practice(account_a, 0, 100);
  revision_after := (page->>'cursor')::bigint;
  if revision_after <> revision_before then
    raise exception 'Idempotent resend must not allocate a new revision';
  end if;
end;
$$;

rollback;
