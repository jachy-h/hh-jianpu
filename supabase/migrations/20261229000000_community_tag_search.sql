begin;

-- ============================================================
-- 社区已有标签快速搜索：只返回匹配的标签文本与使用次数排序
-- ============================================================

create or replace function public.search_community_tags(
  search_query text default '',
  max_results integer default 8
) returns table(tag text)
language sql stable security definer set search_path = ''
as $$
  with term as (
    select lower(btrim(coalesce(search_query, ''))) as value
  )
  select item.tag::text as tag
  from public.community_scores score
  cross join lateral unnest(score.tags) as item(tag)
  cross join term
  where score.hidden_at is null
    and item.tag is not null
    and (term.value = '' or strpos(lower(item.tag), term.value) > 0)
  group by item.tag
  order by count(*) desc, item.tag asc
  limit least(greatest(coalesce(max_results, 8), 1), 20);
$$;

revoke all on function public.search_community_tags(text, integer) from public, anon, authenticated;
grant execute on function public.search_community_tags(text, integer) to anon, authenticated;

commit;
