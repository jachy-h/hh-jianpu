begin;

-- ============================================================
-- 移除同曲练法（接力）功能及其数据
-- 保留社区曲谱、隐藏曲谱能力、社区练习记录与站点使用统计
-- ============================================================

drop view if exists public.community_trial_summary;

drop function if exists public.list_community_practice_relays(uuid, integer);
drop function if exists public.list_my_community_relays();
drop function if exists public.get_community_praised_relay_ids(uuid[]);
drop function if exists public.publish_community_relay(uuid, integer, integer, integer, numeric, text, uuid, uuid);
drop function if exists public.withdraw_community_relay(uuid);
drop function if exists public.praise_community_relay(uuid);
drop function if exists public.unpraise_community_relay(uuid);
drop function if exists public.get_community_receipts();
drop function if exists public.mark_community_receipts_seen();
drop function if exists public.report_community_content(text, uuid, text);
drop function if exists public.purge_expired_community_relays();
drop function if exists public.community_consume_rate_limit(uuid, text, integer);
drop function if exists public.record_community_trial_event(text);

create or replace function public.admin_moderate_community_content(
  p_target_type text,
  p_target_id uuid,
  p_hidden boolean,
  p_reason text default null
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  clean_reason text;
begin
  if p_target_type is distinct from 'score'
     or p_target_id is null or p_hidden is null then
    raise exception 'Invalid moderation request' using errcode = '22023';
  end if;
  if p_hidden then
    clean_reason := coalesce(nullif(btrim(p_reason), ''), 'moderated');
    if char_length(clean_reason) > 200 or clean_reason ~ '[[:cntrl:]]' then
      raise exception 'Invalid moderation reason' using errcode = '22023';
    end if;
  else
    clean_reason := null;
  end if;

  update public.community_scores
     set hidden_at = case when p_hidden then now() else null end,
         hidden_reason = clean_reason
   where id = p_target_id;
  return found;
end;
$$;

revoke all on function public.admin_moderate_community_content(text, uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.admin_moderate_community_content(text, uuid, boolean, text)
  to service_role;

drop table if exists public.community_practice_praises;
drop table if exists public.community_relays;
drop table if exists public.community_receipts_seen;
drop table if exists public.community_reports;
drop table if exists public.community_write_limits;
drop table if exists public.community_trial_events;

commit;
