begin;

-- ============================================================
-- 删除社区曲谱时清理不再被任何社区曲谱引用的源码评价
-- ============================================================

create or replace function public.delete_community_score(target_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
  target_hash text;
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;

  select source_hash into target_hash
    from public.community_scores
   where id = target_id and owner_id = publisher;
  if not found then
    return false;
  end if;

  -- 与发布/覆盖使用同一内容锁，避免并发重新发布相同源码时被误清理或留下孤立评价。
  perform pg_advisory_xact_lock(hashtextextended(target_hash, 0));

  delete from public.community_scores
   where id = target_id and owner_id = publisher;
  if not found then
    return false;
  end if;

  if not exists (
    select 1 from public.community_scores where source_hash = target_hash
  ) then
    delete from public.community_score_ratings where source_hash = target_hash;
  end if;

  return true;
end;
$$;

revoke all on function public.delete_community_score(uuid) from public, anon, authenticated;
grant execute on function public.delete_community_score(uuid) to authenticated;

commit;
