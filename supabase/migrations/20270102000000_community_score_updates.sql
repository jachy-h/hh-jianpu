begin;

-- ============================================================
-- 社区曲谱更新、衍生来源与公开视图扩展
-- ============================================================

alter table public.community_scores
  add column parent_id uuid references public.community_scores(id) on delete set null,
  add column parent_short_id text,
  add column parent_version integer;

create index community_scores_parent_idx on public.community_scores (parent_id);

-- ============================================================
-- 发布：仅创建新曲谱；支持衍生谱记录来源；保留旧参数兼容旧客户端
-- ============================================================

drop function if exists public.publish_community_score(text, text, uuid, uuid, integer, text[]);

create function public.publish_community_score(
  score_title text,
  score_source text,
  submission_id uuid,
  expected_id uuid default null,
  expected_version integer default null,
  score_tags text[] default '{}',
  parent_id uuid default null,
  parent_version integer default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
  new_title text := regexp_replace(score_title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  source_digest text;
  raw_tag text;
  clean_tag text;
  new_tags text[] := '{}'::text[];
  parent_entry public.community_scores%rowtype;
  new_parent_short_id text;
  target_parent_id uuid := parent_id;
  target_parent_version integer := parent_version;
  entry public.community_scores%rowtype;
  duplicate public.community_scores%rowtype;
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  -- 社区曲谱内容更新走 update_my_community_score；发布只创建新曲谱。
  if expected_id is not null or expected_version is not null then
    raise exception 'Community scores are immutable' using errcode = '22023';
  end if;
  if new_title is null or char_length(new_title) < 1 or char_length(new_title) > 120
     or new_title ~ '[[:cntrl:]]'
     or strpos(new_title, chr(8232)) > 0 or strpos(new_title, chr(8233)) > 0 then
    raise exception 'Invalid community title' using errcode = '22023';
  end if;
  if score_source is null or octet_length(score_source) < 1 or octet_length(score_source) > 131072 then
    raise exception 'Invalid community source' using errcode = '22023';
  end if;
  if (target_parent_id is null) <> (target_parent_version is null) then
    raise exception 'Invalid community parent' using errcode = '22023';
  end if;
  if target_parent_id is not null then
    select * into parent_entry
      from public.community_scores
     where id = target_parent_id and hidden_at is null;
    if not found then
      raise exception 'Invalid community parent' using errcode = '22023';
    end if;
    if target_parent_version < 1 or target_parent_version > parent_entry.version then
      raise exception 'Invalid community parent version' using errcode = '22023';
    end if;
    new_parent_short_id := parent_entry.short_id;
  end if;

  foreach raw_tag in array coalesce(score_tags, '{}'::text[]) loop
    clean_tag := btrim(raw_tag);
    if clean_tag is null or char_length(clean_tag) < 1 or char_length(clean_tag) > 20
       or clean_tag ~ '[[:cntrl:]]' then
      raise exception 'Invalid community tag' using errcode = '22023';
    end if;
    if not clean_tag = any(new_tags) then
      new_tags := array_append(new_tags, clean_tag);
    end if;
  end loop;
  if cardinality(new_tags) > 5 then
    raise exception 'Too many community tags' using errcode = '22023';
  end if;

  source_digest := public.community_source_hash(score_source);
  -- 同一内容串行化，避免并发发布产生重复条目。
  perform pg_advisory_xact_lock(hashtextextended(source_digest, 0));

  -- 重试同一次发布请求保持幂等。
  select * into entry
    from public.community_scores existing
   where existing.owner_id = publisher
     and existing.request_id = submission_id
     and existing.source_hash = source_digest
     and existing.title = new_title
     and existing.parent_id is not distinct from target_parent_id
     and existing.parent_version is not distinct from target_parent_version
   order by existing.created_at, existing.id
   limit 1;
  if found then
    return jsonb_build_object(
      'status', 'published', 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
      'version', entry.version, 'updated_at', entry.updated_at,
      'tags', entry.tags, 'source_hash', entry.source_hash, 'owned', true,
      'parent_id', entry.parent_id, 'parent_short_id', entry.parent_short_id,
      'parent_version', entry.parent_version
    );
  end if;

  -- 完整源码摘要与原文一致即视为同一首曲谱；不同分享名也不重复发布。
  select * into duplicate
    from public.community_scores
   where source_hash = source_digest and source = score_source
   order by created_at, id
   limit 1;
  if found then
    return jsonb_build_object(
      'status', 'duplicate', 'id', duplicate.id, 'short_id', duplicate.short_id,
      'title', duplicate.title, 'version', duplicate.version, 'updated_at', duplicate.updated_at,
      'tags', duplicate.tags, 'source_hash', duplicate.source_hash,
      'owned', duplicate.owner_id = publisher,
      'parent_id', duplicate.parent_id, 'parent_short_id', duplicate.parent_short_id,
      'parent_version', duplicate.parent_version
    );
  end if;

  insert into public.community_scores (
    owner_id, title, source, request_id, tags, parent_id, parent_short_id, parent_version
  ) values (
    publisher, new_title, score_source, submission_id, new_tags,
    target_parent_id, new_parent_short_id, target_parent_version
  )
  returning * into entry;

  return jsonb_build_object(
    'status', 'published', 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
    'version', entry.version, 'updated_at', entry.updated_at,
    'tags', entry.tags, 'source_hash', entry.source_hash, 'owned', true,
    'parent_id', entry.parent_id, 'parent_short_id', entry.parent_short_id,
    'parent_version', entry.parent_version
  );
end;
$$;

revoke all on function public.publish_community_score(text, text, uuid, uuid, integer, text[], uuid, integer)
  from public, anon, authenticated;
grant execute on function public.publish_community_score(text, text, uuid, uuid, integer, text[], uuid, integer)
  to authenticated;

-- ============================================================
-- 发布者更新同一社区曲谱：乐观锁版本递增，保留 ID、短码与来源
-- ============================================================

create function public.update_my_community_score(
  target_id uuid,
  expected_version integer,
  score_title text,
  score_source text,
  submission_id uuid,
  score_tags text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
  new_title text := regexp_replace(score_title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  source_digest text;
  raw_tag text;
  clean_tag text;
  new_tags text[] := '{}'::text[];
  target public.community_scores%rowtype;
  entry public.community_scores%rowtype;
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if target_id is null or submission_id is null or expected_version is null then
    raise exception 'Invalid community update target' using errcode = '22023';
  end if;
  if new_title is null or char_length(new_title) < 1 or char_length(new_title) > 120
     or new_title ~ '[[:cntrl:]]'
     or strpos(new_title, chr(8232)) > 0 or strpos(new_title, chr(8233)) > 0 then
    raise exception 'Invalid community title' using errcode = '22023';
  end if;
  if score_source is null or octet_length(score_source) < 1 or octet_length(score_source) > 131072 then
    raise exception 'Invalid community source' using errcode = '22023';
  end if;

  foreach raw_tag in array coalesce(score_tags, '{}'::text[]) loop
    clean_tag := btrim(raw_tag);
    if clean_tag is null or char_length(clean_tag) < 1 or char_length(clean_tag) > 20
       or clean_tag ~ '[[:cntrl:]]' then
      raise exception 'Invalid community tag' using errcode = '22023';
    end if;
    if not clean_tag = any(new_tags) then
      new_tags := array_append(new_tags, clean_tag);
    end if;
  end loop;
  if cardinality(new_tags) > 5 then
    raise exception 'Too many community tags' using errcode = '22023';
  end if;

  source_digest := public.community_source_hash(score_source);
  perform pg_advisory_xact_lock(hashtextextended(source_digest, 0));

  select * into target
    from public.community_scores
   where id = target_id
   for update;
  if not found or target.hidden_at is not null or target.owner_id <> publisher then
    return jsonb_build_object('status', 'missing');
  end if;

  -- 同一次更新请求重试保持幂等，不重复增加版本。
  if target.request_id = submission_id
     and target.title = new_title
     and target.source = score_source
     and target.tags = new_tags then
    return jsonb_build_object(
      'status', 'published', 'id', target.id, 'short_id', target.short_id, 'title', target.title,
      'version', target.version, 'updated_at', target.updated_at, 'tags', target.tags,
      'source_hash', target.source_hash,
      'parent_id', target.parent_id, 'parent_short_id', target.parent_short_id,
      'parent_version', target.parent_version
    );
  end if;

  if target.version <> expected_version then
    return jsonb_build_object(
      'status', 'conflict', 'id', target.id, 'current_version', target.version,
      'title', target.title, 'updated_at', target.updated_at, 'tags', target.tags,
      'source_hash', target.source_hash
    );
  end if;

  update public.community_scores
     set title = new_title,
         source = score_source,
         tags = new_tags,
         version = version + 1,
         updated_at = now(),
         request_id = submission_id
   where id = target_id
     and owner_id = publisher
     and version = expected_version
  returning * into entry;
  if not found then
    return jsonb_build_object(
      'status', 'conflict', 'id', target.id, 'current_version', target.version,
      'title', target.title, 'updated_at', target.updated_at, 'tags', target.tags,
      'source_hash', target.source_hash
    );
  end if;

  return jsonb_build_object(
    'status', 'published', 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
    'version', entry.version, 'updated_at', entry.updated_at, 'tags', entry.tags,
    'source_hash', entry.source_hash,
    'parent_id', entry.parent_id, 'parent_short_id', entry.parent_short_id,
    'parent_version', entry.parent_version
  );
end;
$$;

revoke all on function public.update_my_community_score(uuid, integer, text, text, uuid, text[])
  from public, anon, authenticated;
grant execute on function public.update_my_community_score(uuid, integer, text, text, uuid, text[])
  to authenticated;

-- ============================================================
-- 公开视图补充来源曲谱信息（父级隐藏时不暴露标题）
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
    parent.title as parent_title
  from public.community_scores score
  left join public.community_profiles profile on profile.user_id = score.owner_id
  left join public.community_scores parent on parent.id = score.parent_id and parent.hidden_at is null
  where score.hidden_at is null;

revoke all on public.community_score_feed from public, anon, authenticated;
grant select on public.community_score_feed to anon, authenticated;

-- ============================================================
-- 我分享的曲谱：返回摘要、标签与来源信息
-- ============================================================

drop function if exists public.list_my_community_scores();

create function public.list_my_community_scores()
returns table (
  id uuid,
  short_id text,
  title text,
  version integer,
  updated_at timestamptz,
  tags text[],
  source_hash text,
  parent_id uuid,
  parent_short_id text,
  parent_version integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    score.id, score.short_id, score.title, score.version, score.updated_at,
    score.tags, score.source_hash, score.parent_id, score.parent_short_id, score.parent_version
  from public.community_scores score
  where score.owner_id = auth.uid()
  order by score.updated_at desc, score.id desc;
$$;

revoke all on function public.list_my_community_scores() from public, anon, authenticated;
grant execute on function public.list_my_community_scores() to authenticated;

commit;
