begin;

-- 校验练法相关对象已移除，同时保留社区隐藏曲谱与站点使用统计对象。
do $$
begin
  assert to_regclass('public.community_relays') is null, 'community_relays 仍存在';
  assert to_regclass('public.community_practice_praises') is null, 'community_practice_praises 仍存在';
  assert to_regclass('public.community_receipts_seen') is null, 'community_receipts_seen 仍存在';
  assert to_regclass('public.community_reports') is null, 'community_reports 仍存在';
  assert to_regclass('public.community_write_limits') is null, 'community_write_limits 仍存在';
  assert to_regclass('public.community_trial_events') is null, 'community_trial_events 仍存在';
  assert to_regclass('public.community_trial_summary') is null, 'community_trial_summary 仍存在';
  assert to_regprocedure('public.publish_community_relay(uuid, integer, integer, integer, numeric, text, uuid, uuid)') is null, 'publish_community_relay 仍存在';
  assert to_regprocedure('public.praise_community_relay(uuid)') is null, 'praise_community_relay 仍存在';
  assert to_regprocedure('public.get_community_receipts()') is null, 'get_community_receipts 仍存在';
  assert to_regprocedure('public.report_community_content(text, uuid, text)') is null, 'report_community_content 仍存在';
  assert to_regprocedure('public.record_community_trial_event(text)') is null, 'record_community_trial_event 仍存在';
  assert to_regclass('public.site_usage_browsers') is not null, 'site_usage_browsers 缺失';
  assert to_regclass('public.site_usage_summary') is not null, 'site_usage_summary 缺失';
  assert to_regprocedure('public.record_site_usage(uuid, text)') is not null, 'record_site_usage 缺失';
  assert to_regprocedure('public.admin_moderate_community_content(text, uuid, boolean, text)') is not null, 'admin_moderate_community_content 缺失';
  assert not exists (
    select 1 from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'admin_moderate_community_content'
      and p.prosrc like '%community_relays%'
  ), 'admin_moderate_community_content 仍引用 community_relays';
end;
$$;

rollback;
