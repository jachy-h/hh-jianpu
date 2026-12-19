begin;

-- ============================================================
-- 社区曲谱标签上限从 3 放宽到 5：同步校验函数、CHECK 约束与发布 RPC
-- ============================================================

create or replace function public.valid_community_tags(tags text[])
returns boolean
language sql immutable strict set search_path = ''
as $$
  select cardinality(tags) <= 5
    and array_position(tags, null) is null
    and not exists (
      select 1 from unnest(tags) as tag
      where char_length(tag) not between 1 and 20
         or tag ~ '[[:cntrl:]]'
    )
    and (select count(distinct tag) from unnest(tags) as tag) = cardinality(tags);
$$;

revoke all on function public.valid_community_tags(text[]) from public, anon, authenticated;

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
  new_title_key text := lower(regexp_replace(score_title, '^[[:space:]]+|[[:space:]]+$', '', 'g') collate "C");
  source_digest text;
  raw_tag text;
  clean_tag text;
  new_tags text[] := '{}'::text[];
  entry public.community_scores%rowtype;
  target public.community_scores%rowtype;
  duplicate public.community_scores%rowtype;
  outcome text;
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if expected_id is null and expected_version is not null
     or expected_id is not null and expected_version is null then
    raise exception 'Invalid overwrite target' using errcode = '22023';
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
  -- 同一内容串行化，避免并发发布或覆盖时产生新重复条目。
  perform pg_advisory_xact_lock(hashtextextended(source_digest, 0));

  if expected_id is null then
    -- 重试同一次发布请求保持幂等。
    select * into entry
      from public.community_scores
     where owner_id = publisher and request_id = submission_id;
    if found and entry.source_hash = source_digest and entry.title_key = new_title_key then
      return jsonb_build_object(
        'status', 'published', 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
        'version', entry.version, 'updated_at', entry.updated_at,
        'can_overwrite', true, 'tags', entry.tags, 'source_hash', entry.source_hash
      );
    end if;

    select * into duplicate
      from public.community_scores
     where source_hash = source_digest and source = score_source
     order by created_at, id
     limit 1;
    if found then
      return jsonb_build_object(
        'status', 'duplicate', 'id', duplicate.id, 'short_id', duplicate.short_id,
        'title', duplicate.title, 'version', duplicate.version, 'updated_at', duplicate.updated_at,
        'can_overwrite', duplicate.owner_id = publisher, 'tags', duplicate.tags,
        'source_hash', duplicate.source_hash
      );
    end if;

    insert into public.community_scores (owner_id, title, source, request_id, tags)
      values (publisher, new_title, score_source, submission_id, new_tags)
      on conflict (title_key) do nothing returning * into entry;
  else
    select * into target from public.community_scores where id = expected_id for update;
    if found and target.owner_id = publisher and target.request_id = submission_id
       and target.source_hash = source_digest and target.title_key = new_title_key then
      return jsonb_build_object(
        'status', 'published', 'id', target.id, 'short_id', target.short_id, 'title', target.title,
        'version', target.version, 'updated_at', target.updated_at,
        'can_overwrite', true, 'tags', target.tags, 'source_hash', target.source_hash
      );
    end if;

    select * into duplicate
      from public.community_scores
     where source_hash = source_digest and source = score_source and id <> expected_id
     order by created_at, id
     limit 1;
    if found then
      return jsonb_build_object(
        'status', 'duplicate', 'id', duplicate.id, 'short_id', duplicate.short_id,
        'title', duplicate.title, 'version', duplicate.version, 'updated_at', duplicate.updated_at,
        'can_overwrite', duplicate.owner_id = publisher, 'tags', duplicate.tags,
        'source_hash', duplicate.source_hash
      );
    end if;

    update public.community_scores
       set title = new_title, source = score_source, tags = new_tags,
           version = version + 1, updated_at = now(), request_id = submission_id
     where id = expected_id and owner_id = publisher and version = expected_version
       and title_key = new_title_key
     returning * into entry;
  end if;

  if found then
    outcome := 'published';
  else
    select * into entry from public.community_scores where title_key = new_title_key;
    if not found then
      return jsonb_build_object('status', 'missing');
    end if;
    outcome := case when entry.owner_id = publisher and entry.request_id = submission_id
      then 'published' else 'conflict' end;
  end if;

  return jsonb_build_object(
    'status', outcome, 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
    'version', entry.version, 'updated_at', entry.updated_at,
    'can_overwrite', entry.owner_id = publisher, 'tags', entry.tags,
    'source_hash', entry.source_hash
  );
end;
$$;

revoke all on function public.publish_community_score(text, text, uuid, uuid, integer, text[])
  from public, anon, authenticated;
grant execute on function public.publish_community_score(text, text, uuid, uuid, integer, text[])
  to authenticated;

commit;
