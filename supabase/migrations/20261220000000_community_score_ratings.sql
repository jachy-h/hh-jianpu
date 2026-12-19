begin;

-- ============================================================
-- 完整源码身份
-- ============================================================

create function public.community_source_hash(source text)
returns text
language sql immutable strict set search_path = ''
as $$
  select encode(extensions.digest(convert_to(source, 'UTF8'), 'sha256'), 'hex');
$$;
revoke all on function public.community_source_hash(text) from public, anon, authenticated;

alter table public.community_scores
  add column source_hash text generated always as (public.community_source_hash(source)) stored;

create index community_scores_source_hash_idx
  on public.community_scores (source_hash, created_at, id);

-- ============================================================
-- 社区评价
-- ============================================================

create function public.community_rating_instrument_key(instrument text)
returns text
language sql immutable strict set search_path = ''
as $$
  select lower(btrim(instrument));
$$;
revoke all on function public.community_rating_instrument_key(text) from public, anon, authenticated;

create function public.valid_community_rating_score(value numeric)
returns boolean
language sql immutable strict set search_path = ''
as $$
  select value in (1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5);
$$;
revoke all on function public.valid_community_rating_score(numeric) from public, anon, authenticated;

create table public.community_score_ratings (
  user_id uuid not null references auth.users(id) on delete cascade,
  source_hash text not null check (source_hash ~ '^[0-9a-f]{64}$'),
  instrument text not null check (
    char_length(instrument) between 1 and 40
    and instrument = btrim(instrument)
    and instrument !~ '[[:cntrl:]]'
  ),
  instrument_key text not null check (
    char_length(instrument_key) between 1 and 40
    and instrument_key = public.community_rating_instrument_key(instrument)
  ),
  rhythm numeric(2, 1) not null check (public.valid_community_rating_score(rhythm)),
  pitch numeric(2, 1) not null check (public.valid_community_rating_score(pitch)),
  chromatic numeric(2, 1) not null check (public.valid_community_rating_score(chromatic)),
  technique numeric(2, 1) not null check (public.valid_community_rating_score(technique)),
  phrasing numeric(2, 1) not null check (public.valid_community_rating_score(phrasing)),
  structure numeric(2, 1) not null check (public.valid_community_rating_score(structure)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, source_hash, instrument_key)
);

alter table public.community_score_ratings enable row level security;
revoke all on public.community_score_ratings from public, anon, authenticated;

-- 公开聚合：只暴露各维平均分、人数和乐器展示名，不暴露单个账号评价。
create view public.community_score_rating_summary with (security_barrier = true) as
  select
    source_hash,
    instrument_key,
    min(instrument) as instrument,
    count(*)::integer as rating_count,
    avg(rhythm)::double precision as rhythm,
    avg(pitch)::double precision as pitch,
    avg(chromatic)::double precision as chromatic,
    avg(technique)::double precision as technique,
    avg(phrasing)::double precision as phrasing,
    avg(structure)::double precision as structure
  from public.community_score_ratings
  group by source_hash, instrument_key;

revoke all on public.community_score_rating_summary from public, anon, authenticated;
grant select on public.community_score_rating_summary to anon, authenticated;

create or replace view public.community_score_feed with (security_barrier = true) as
  select score.id, score.title, score.source, score.version, score.updated_at,
         profile.nickname, score.short_id, score.tags, score.source_hash, score.created_at
  from public.community_scores score
  left join public.community_profiles profile on profile.user_id = score.owner_id;

revoke all on public.community_score_feed from public, anon, authenticated;
grant select on public.community_score_feed to anon, authenticated;

-- ============================================================
-- 评价 RPC
-- ============================================================

create function public.get_community_score_rating(p_source_hash text, p_instrument_key text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  rating public.community_score_ratings%rowtype;
begin
  if auth.uid() is null then
    return null;
  end if;
  select * into rating
    from public.community_score_ratings
   where user_id = auth.uid()
     and source_hash = p_source_hash
     and instrument_key = p_instrument_key;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'source_hash', rating.source_hash,
    'instrument', rating.instrument,
    'instrument_key', rating.instrument_key,
    'rhythm', rating.rhythm,
    'pitch', rating.pitch,
    'chromatic', rating.chromatic,
    'technique', rating.technique,
    'phrasing', rating.phrasing,
    'structure', rating.structure,
    'updated_at', rating.updated_at
  );
end;
$$;

revoke all on function public.get_community_score_rating(text, text) from public, anon, authenticated;
grant execute on function public.get_community_score_rating(text, text) to authenticated;

create function public.rate_community_score(
  p_score_id uuid,
  p_source_hash text,
  p_instrument text,
  p_rhythm numeric,
  p_pitch numeric,
  p_chromatic numeric,
  p_technique numeric,
  p_phrasing numeric,
  p_structure numeric
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  rater uuid := auth.uid();
  clean_instrument text := btrim(p_instrument);
  clean_key text;
  entry public.community_scores%rowtype;
  saved public.community_score_ratings%rowtype;
begin
  if rater is null or not exists (
    select 1 from public.community_profiles where user_id = rater
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if p_score_id is null or p_source_hash is null or p_source_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid community score reference' using errcode = '22023';
  end if;
  if clean_instrument is null or char_length(clean_instrument) < 1 or char_length(clean_instrument) > 40
     or clean_instrument ~ '[[:cntrl:]]' then
    raise exception 'Invalid rating instrument' using errcode = '22023';
  end if;
  clean_key := public.community_rating_instrument_key(clean_instrument);
  if p_rhythm is null or p_pitch is null or p_chromatic is null
     or p_technique is null or p_phrasing is null or p_structure is null
     or not public.valid_community_rating_score(p_rhythm)
     or not public.valid_community_rating_score(p_pitch)
     or not public.valid_community_rating_score(p_chromatic)
     or not public.valid_community_rating_score(p_technique)
     or not public.valid_community_rating_score(p_phrasing)
     or not public.valid_community_rating_score(p_structure) then
    raise exception 'Invalid rating score' using errcode = '22023';
  end if;

  select * into entry from public.community_scores where id = p_score_id for share;
  if not found then
    raise exception 'Community score not found' using errcode = 'P0002';
  end if;
  if entry.source_hash <> p_source_hash then
    raise exception 'Community score source changed' using errcode = '22023';
  end if;

  insert into public.community_score_ratings (
    user_id, source_hash, instrument, instrument_key,
    rhythm, pitch, chromatic, technique, phrasing, structure
  ) values (
    rater, entry.source_hash, clean_instrument, clean_key,
    p_rhythm, p_pitch, p_chromatic, p_technique, p_phrasing, p_structure
  )
  on conflict (user_id, source_hash, instrument_key) do update
    set instrument = excluded.instrument,
        rhythm = excluded.rhythm,
        pitch = excluded.pitch,
        chromatic = excluded.chromatic,
        technique = excluded.technique,
        phrasing = excluded.phrasing,
        structure = excluded.structure,
        updated_at = now()
    returning * into saved;

  return jsonb_build_object(
    'source_hash', saved.source_hash,
    'instrument', saved.instrument,
    'instrument_key', saved.instrument_key,
    'rhythm', saved.rhythm,
    'pitch', saved.pitch,
    'chromatic', saved.chromatic,
    'technique', saved.technique,
    'phrasing', saved.phrasing,
    'structure', saved.structure,
    'updated_at', saved.updated_at
  );
end;
$$;

revoke all on function public.rate_community_score(uuid, text, text, numeric, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated;
grant execute on function public.rate_community_score(uuid, text, text, numeric, numeric, numeric, numeric, numeric, numeric)
  to authenticated;

-- ============================================================
-- 发布 RPC：保留原文、按完整源码去重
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
  if cardinality(new_tags) > 3 then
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
