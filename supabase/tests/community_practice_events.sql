-- Run after the migrations in a test database. All fixtures are rolled back.
begin;

insert into public.community_invites (code_hash) values (repeat('8', 64)), (repeat('9', 64));
insert into auth.users (id, email, raw_app_meta_data) values
  ('00000000-0000-4000-8000-0000000000e1', 'practice_events_a@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'practice_events_a', 'nickname', '会话练习甲', 'invite_hash', repeat('8', 64)))),
  ('00000000-0000-4000-8000-0000000000e2', 'practice_events_b@community.hh-jianpu.invalid',
    jsonb_build_object('community_registration', jsonb_build_object(
      'username', 'practice_events_b', 'nickname', '会话练习乙', 'invite_hash', repeat('9', 64))));

insert into public.community_scores (id, owner_id, title, source, request_id) values (
  '00000000-0000-4000-8000-0000000001e1', '00000000-0000-4000-8000-0000000000e1',
  '会话练习测试曲', 'Q 1 3 5 3 |', gen_random_uuid()
);

set local role authenticated;

do $$
declare
  account_a constant uuid := '00000000-0000-4000-8000-0000000000e1';
  account_b constant uuid := '00000000-0000-4000-8000-0000000000e2';
  device_a constant uuid := '00000000-0000-4000-8000-0000000002e1';
  device_b constant uuid := '00000000-0000-4000-8000-0000000002e2';
  score_a constant uuid := '00000000-0000-4000-8000-0000000001e1';
  today date := (now() at time zone 'UTC')::date;
  event_at timestamptz := date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  event_a jsonb := jsonb_build_object('id', 'practice-event-a', 'date', today,
    'practiced_at', event_at, 'duration_seconds', 42, 'score_id', score_a);
  event_b jsonb := jsonb_build_object('id', 'practice-event-b', 'date', today,
    'practiced_at', event_at, 'duration_seconds', 30, 'score_id', score_a);
  legacy jsonb := jsonb_build_array(jsonb_build_object('date', today, 'practice_count', 2, 'duration_seconds', 0));
  old_device jsonb := jsonb_build_array(jsonb_build_object('date', today, 'practice_count', 3, 'duration_seconds', 42));
  summary jsonb;
  participants integer;
begin
  perform set_config('request.jwt.claim.sub', account_a::text, true);
  perform public.sync_community_practice_stats(device_a, event_at, old_device);
  summary := public.sync_community_practice_events(account_a, device_a, jsonb_build_array(event_a), legacy);
  if (summary->>'practice_count')::integer <> 3 or (summary->>'practice_duration_seconds')::integer <> 42 then
    raise exception 'Migrating the old device should replace its previous totals: %', summary;
  end if;

  -- A stale tab still using the old RPC cannot restore the upgraded device's previous totals.
  perform public.sync_community_practice_stats(device_a, event_at, old_device);
  summary := public.sync_community_practice_events(account_a, device_b, jsonb_build_array(event_a, event_b), '[]');
  if (summary->>'practice_count')::integer <> 4 or (summary->>'practice_duration_seconds')::integer <> 72 then
    raise exception 'The mirrored event must count once and the independent event once: %', summary;
  end if;
  summary := public.sync_community_practice_events(account_a, device_b,
    jsonb_build_array(event_b || jsonb_build_object('duration_seconds', 45)), '[]');
  if (summary->>'practice_count')::integer <> 4 or (summary->>'practice_duration_seconds')::integer <> 87 then
    raise exception 'Retry should update duration without adding a new practice: %', summary;
  end if;

  perform set_config('request.jwt.claim.sub', account_b::text, true);
  begin
    perform public.sync_community_practice_events(account_a, device_a, jsonb_build_array(event_a), '[]');
    raise exception 'An RPC queued for the previous account must fail';
  exception when insufficient_privilege then null;
  end;
  summary := public.sync_community_practice_events(account_b, device_a, jsonb_build_array(event_a), '[]');
  if (summary->>'practice_count')::integer <> 0 then
    raise exception 'An already claimed practice must not move to another account: %', summary;
  end if;

  perform set_config('request.jwt.claim.sub', account_a::text, true);
  select participant_count into participants from public.get_community_score_practice_summaries(array[score_a]);
  if participants is distinct from 1 then
    raise exception 'Two devices on one account should display one practitioner: %', participants;
  end if;

  summary := public.sync_community_practice_events(account_a, device_a, '[]', '[]', false);
  if (summary->>'enabled')::boolean or (summary->>'practice_count')::integer <> 0 then
    raise exception 'Opt out should clear the account aggregate: %', summary;
  end if;
  if exists (select 1 from public.get_community_score_practice_summaries(array[score_a])) then
    raise exception 'Opt out should clear public song practice';
  end if;
  summary := public.sync_community_practice_events(account_a, device_a, jsonb_build_array(event_a), legacy);
  if (summary->>'practice_count')::integer <> 0 then
    raise exception 'A queued upload should not restore data after opt out';
  end if;
  summary := public.sync_community_practice_events(account_a, device_a, jsonb_build_array(event_a), legacy, true);
  if (summary->>'practice_count')::integer <> 3 then
    raise exception 'Re-enabling should restore this account’s submitted local history: %', summary;
  end if;
end;
$$;

rollback;
