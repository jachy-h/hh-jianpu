begin;

-- ============================================================
-- 社区曲谱精选标记：后台可标记 / 取消精选，公开视图暴露 is_featured。
-- 已隐藏曲谱不能是精选；隐藏时自动清空精选标记。
-- ============================================================

alter table public.community_scores
  add column featured_at timestamptz;

-- ============================================================
-- 公开视图补充精选状态
-- ============================================================

drop view public.community_score_feed;

create view public.community_score_feed with (security_barrier = true) as
  select
    score.id,
    score.title,
    score.source,
    score.version,
    to_char(score.updated_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as updated_at,
    profile.nickname,
    score.short_id,
    score.tags,
    score.source_hash,
    to_char(score.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as created_at,
    score.parent_id,
    score.parent_short_id,
    score.parent_version,
    parent.title as parent_title,
    (score.featured_at is not null) as is_featured
  from public.community_scores score
  left join public.community_profiles profile on profile.user_id = score.owner_id
  left join public.community_scores parent on parent.id = score.parent_id and parent.hidden_at is null
  where score.hidden_at is null;

revoke all on public.community_score_feed from public, anon, authenticated;
grant select on public.community_score_feed to anon, authenticated;

-- ============================================================
-- 管理员：社区曲谱列表与详情补充精选时间
-- ============================================================

create or replace function public.admin_list_community_scores(
  p_search text default '',
  p_limit integer default 20,
  p_offset integer default 0
) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  term text := lower(btrim(coalesce(p_search, '')));
  lim integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  off integer := greatest(coalesce(p_offset, 0), 0);
  total bigint;
  rows jsonb;
begin
  select count(*) into total
  from public.community_scores score
  left join public.community_profiles p on p.user_id = score.owner_id
  where term = ''
     or strpos(lower(score.title), term) > 0
     or strpos(lower(score.short_id), term) > 0
     or strpos(lower(coalesce(p.username, '')), term) > 0
     or strpos(lower(coalesce(p.nickname, '')), term) > 0;

  select coalesce(jsonb_agg(item order by updated_at desc, id desc), '[]'::jsonb) into rows
  from (
    select
      jsonb_build_object(
        'id', score.id,
        'short_id', score.short_id,
        'title', score.title,
        'owner_id', score.owner_id,
        'owner_username', p.username,
        'owner_nickname', p.nickname,
        'version', score.version,
        'tags', score.tags,
        'source_hash', score.source_hash,
        'source_length', char_length(score.source),
        'created_at', score.created_at,
        'updated_at', score.updated_at,
        'hidden_at', score.hidden_at,
        'hidden_reason', score.hidden_reason,
        'featured_at', score.featured_at,
        'parent_short_id', score.parent_short_id,
        'parent_version', score.parent_version
      ) as item,
      score.updated_at,
      score.id
    from public.community_scores score
    left join public.community_profiles p on p.user_id = score.owner_id
    where term = ''
       or strpos(lower(score.title), term) > 0
       or strpos(lower(score.short_id), term) > 0
       or strpos(lower(coalesce(p.username, '')), term) > 0
       or strpos(lower(coalesce(p.nickname, '')), term) > 0
    order by score.updated_at desc, score.id desc
    limit lim offset off
  ) page;

  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

revoke all on function public.admin_list_community_scores(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_community_scores(text, integer, integer) to authenticated;

create or replace function public.admin_get_community_score(p_id uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  result jsonb;
begin
  select jsonb_build_object(
    'id', score.id,
    'short_id', score.short_id,
    'title', score.title,
    'source', score.source,
    'owner_id', score.owner_id,
    'owner_username', p.username,
    'owner_nickname', p.nickname,
    'version', score.version,
    'tags', score.tags,
    'source_hash', score.source_hash,
    'created_at', score.created_at,
    'updated_at', score.updated_at,
    'hidden_at', score.hidden_at,
    'hidden_reason', score.hidden_reason,
    'featured_at', score.featured_at,
    'parent_id', score.parent_id,
    'parent_short_id', score.parent_short_id,
    'parent_version', score.parent_version
  ) into result
  from public.community_scores score
  left join public.community_profiles p on p.user_id = score.owner_id
  where score.id = p_id;

  if result is null then
    raise exception 'Community score not found' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

revoke all on function public.admin_get_community_score(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_community_score(uuid) to authenticated;

-- 隐藏时同步清空精选标记，恢复后保持未精选。
create or replace function public.admin_set_community_score_hidden(
  p_id uuid,
  p_hidden boolean,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  clean_reason text := null;
  updated public.community_scores%rowtype;
begin
  if p_id is null or p_hidden is null then
    raise exception 'Invalid moderation request' using errcode = '22023';
  end if;
  if p_hidden then
    clean_reason := coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'moderated');
    if char_length(clean_reason) > 200 or clean_reason ~ '[[:cntrl:]]' then
      raise exception 'Invalid moderation reason' using errcode = '22023';
    end if;
  end if;

  update public.community_scores
     set hidden_at = case when p_hidden then now() else null end,
         hidden_reason = clean_reason,
         featured_at = case when p_hidden then null else featured_at end
   where id = p_id
   returning * into updated;
  if not found then
    raise exception 'Community score not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', updated.id,
    'short_id', updated.short_id,
    'title', updated.title,
    'hidden_at', updated.hidden_at,
    'hidden_reason', updated.hidden_reason,
    'featured_at', updated.featured_at
  );
end;
$$;

revoke all on function public.admin_set_community_score_hidden(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_set_community_score_hidden(uuid, boolean, text) to authenticated;

-- ============================================================
-- 管理员：设置 / 取消社区曲谱精选
-- ============================================================

create function public.admin_set_community_score_featured(
  p_id uuid,
  p_featured boolean
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  target public.community_scores%rowtype;
  updated public.community_scores%rowtype;
begin
  if p_id is null or p_featured is null then
    raise exception 'Invalid featured request' using errcode = '22023';
  end if;

  select * into target
    from public.community_scores
   where id = p_id
   for update;
  if not found then
    raise exception 'Community score not found' using errcode = 'P0002';
  end if;
  if p_featured and target.hidden_at is not null then
    raise exception 'Hidden community score cannot be featured' using errcode = '22023';
  end if;

  update public.community_scores
     set featured_at = case
       when p_featured then coalesce(featured_at, now())
       else null
     end
   where id = p_id
   returning * into updated;

  return jsonb_build_object(
    'id', updated.id,
    'short_id', updated.short_id,
    'title', updated.title,
    'hidden_at', updated.hidden_at,
    'featured_at', updated.featured_at
  );
end;
$$;

revoke all on function public.admin_set_community_score_featured(uuid, boolean) from public, anon, authenticated;
grant execute on function public.admin_set_community_score_featured(uuid, boolean) to authenticated;

commit;
