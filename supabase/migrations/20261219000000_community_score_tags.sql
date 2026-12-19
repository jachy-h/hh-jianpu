begin;

create function public.valid_community_tags(tags text[])
returns boolean
language sql immutable strict set search_path = ''
as $$
  select cardinality(tags) <= 3
    and array_position(tags, null) is null
    and not exists (
      select 1 from unnest(tags) as tag
      where char_length(tag) not between 1 and 20
         or tag ~ '[[:cntrl:]]'
    )
    and (select count(distinct tag) from unnest(tags) as tag) = cardinality(tags);
$$;

revoke all on function public.valid_community_tags(text[]) from public, anon, authenticated;

alter table public.community_scores
  add column tags text[] not null default '{}'::text[];

alter table public.community_scores
  add constraint community_scores_tags_valid check (public.valid_community_tags(tags));

create or replace view public.community_score_feed with (security_barrier = true) as
  select score.id, score.title, score.source, score.version, score.updated_at,
         profile.nickname, score.short_id, score.tags
  from public.community_scores score
  left join public.community_profiles profile on profile.user_id = score.owner_id;

revoke all on public.community_score_feed from public, anon, authenticated;
grant select on public.community_score_feed to anon, authenticated;

drop function public.publish_community_score(text, text, uuid, uuid, integer);

create function public.publish_community_score(
  score_title text, score_source text, submission_id uuid,
  expected_id uuid default null, expected_version integer default null,
  score_tags text[] default '{}'
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
  new_title text := regexp_replace(score_title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  raw_tag text;
  clean_tag text;
  new_tags text[] := '{}'::text[];
  entry public.community_scores%rowtype;
  outcome text;
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if (expected_id is null) <> (expected_version is null) then
    raise exception 'Invalid overwrite target' using errcode = '22023';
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

  if expected_id is null then
    insert into public.community_scores (owner_id, title, source, request_id, tags)
      values (publisher, new_title, score_source, submission_id, new_tags)
      on conflict (title_key) do nothing returning * into entry;
  else
    update public.community_scores
       set source = score_source, tags = new_tags, version = version + 1,
           updated_at = now(), request_id = submission_id
     where id = expected_id and owner_id = publisher and version = expected_version
       and title_key = lower(new_title collate "C")
     returning * into entry;
  end if;

  if found then
    outcome := 'published';
  else
    select * into entry from public.community_scores where title_key = lower(new_title collate "C");
    if not found then
      return jsonb_build_object('status', 'missing');
    end if;
    outcome := case when entry.owner_id = publisher and entry.request_id = submission_id
      then 'published' else 'conflict' end;
  end if;

  return jsonb_build_object(
    'status', outcome, 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
    'version', entry.version, 'updated_at', entry.updated_at,
    'can_overwrite', entry.owner_id = publisher, 'tags', entry.tags
  );
end;
$$;

revoke all on function public.publish_community_score(text, text, uuid, uuid, integer, text[])
  from public, anon, authenticated;
grant execute on function public.publish_community_score(text, text, uuid, uuid, integer, text[])
  to authenticated;

commit;
