begin;

-- ============================================================
-- 移除社区曲谱评价：删除评价表、聚合视图、RPC 与辅助函数
-- 保留完整源码 SHA-256 摘要、发布去重与社区曲谱其它能力。
-- ============================================================

create or replace function public.delete_community_score(target_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;

  delete from public.community_scores
   where id = target_id and owner_id = publisher;
  return found;
end;
$$;

revoke all on function public.delete_community_score(uuid) from public, anon, authenticated;
grant execute on function public.delete_community_score(uuid) to authenticated;

drop function if exists public.rate_community_score(
  uuid, text, text, numeric, numeric, numeric, numeric, numeric, numeric
);
drop function if exists public.get_community_score_rating(text, text);
drop view if exists public.community_score_rating_summary;
drop table if exists public.community_score_ratings;
drop function if exists public.valid_community_rating_score(numeric);
drop function if exists public.community_rating_instrument_key(text);

commit;
