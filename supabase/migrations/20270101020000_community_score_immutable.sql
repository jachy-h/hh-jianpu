begin;

-- ============================================================
-- 社区曲谱不可变：只按完整源码哈希去重，发布只创建新曲谱
-- ============================================================

create or replace function public.publish_community_score(
  score_title text, score_source text, submission_id uuid,
  expected_id uuid default null, expected_version integer default null,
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
  entry public.community_scores%rowtype;
  duplicate public.community_scores%rowtype;
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  -- 保留旧参数签名用于兼容，但已发布曲谱不可覆盖修改。
  if expected_id is not null or expected_version is not null then
    raise exception 'Community scores are immutable' using errcode = '22023';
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
  -- 同一内容串行化，避免并发发布产生重复条目。
  perform pg_advisory_xact_lock(hashtextextended(source_digest, 0));

  -- 重试同一次发布请求保持幂等。
  select * into entry
    from public.community_scores
   where owner_id = publisher
     and request_id = submission_id
     and source_hash = source_digest
     and title = new_title
   order by created_at, id
   limit 1;
  if found then
    return jsonb_build_object(
      'status', 'published', 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
      'version', entry.version, 'updated_at', entry.updated_at,
      'tags', entry.tags, 'source_hash', entry.source_hash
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
      'tags', duplicate.tags, 'source_hash', duplicate.source_hash
    );
  end if;

  insert into public.community_scores (owner_id, title, source, request_id, tags)
    values (publisher, new_title, score_source, submission_id, new_tags)
    returning * into entry;

  return jsonb_build_object(
    'status', 'published', 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
    'version', entry.version, 'updated_at', entry.updated_at,
    'tags', entry.tags, 'source_hash', entry.source_hash
  );
end;
$$;

revoke all on function public.publish_community_score(text, text, uuid, uuid, integer, text[])
  from public, anon, authenticated;
grant execute on function public.publish_community_score(text, text, uuid, uuid, integer, text[])
  to authenticated;

-- 标题不再作为唯一约束：源码哈希是唯一去重依据，修改版可使用相同分享名发布为新曲谱。
alter table public.community_scores drop column if exists title_key;

commit;
