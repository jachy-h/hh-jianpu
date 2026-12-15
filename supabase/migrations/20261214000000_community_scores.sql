begin;

create table public.community_scores (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 120 and title !~ '[[:cntrl:]]'),
  title_key text collate "C" generated always as (lower(title collate "C")) stored unique,
  source text not null check (octet_length(source) between 1 and 131072),
  version integer not null default 1,
  request_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index community_scores_recent_idx on public.community_scores (updated_at desc, id desc);
alter table public.community_scores enable row level security;
revoke all on public.community_scores from public, anon, authenticated;
grant select (id, title, source, version, updated_at) on public.community_scores to anon, authenticated;
create policy "Community scores are publicly readable"
  on public.community_scores for select to anon, authenticated using (true);

create function public.publish_community_score(
  score_title text, score_source text, submission_id uuid,
  expected_id uuid default null, expected_version integer default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
  new_title text := regexp_replace(score_title, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  entry public.community_scores%rowtype;
  outcome text;
begin
  if publisher is null or coalesce(auth.jwt()->>'is_anonymous', 'false') = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if (expected_id is null) <> (expected_version is null) then
    raise exception 'Invalid overwrite target' using errcode = '22023';
  end if;

  if expected_id is null then
    insert into public.community_scores (owner_id, title, source, request_id)
      values (publisher, new_title, score_source, submission_id)
      on conflict (title_key) do nothing returning * into entry;
  else
    update public.community_scores
       set source = score_source, version = version + 1,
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
    'status', outcome, 'id', entry.id, 'title', entry.title, 'version', entry.version,
    'updated_at', entry.updated_at, 'can_overwrite', entry.owner_id = publisher
  );
end;
$$;

revoke all on function public.publish_community_score(text, text, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.publish_community_score(text, text, uuid, uuid, integer) to authenticated;

commit;
