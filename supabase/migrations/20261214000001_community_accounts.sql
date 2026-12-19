begin;

create table public.community_invites (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  used_at timestamptz
);

create table public.community_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  nickname text not null check (char_length(nickname) between 1 and 32 and nickname !~ '[[:cntrl:]]')
);

alter table public.community_invites enable row level security;
alter table public.community_profiles enable row level security;
revoke all on public.community_invites, public.community_profiles from public, anon, authenticated;
grant select (code_hash, used_at, revoked_at) on public.community_invites to service_role;

create function public.create_community_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  registration jsonb := new.raw_app_meta_data->'community_registration';
  login_name text := registration->>'username';
begin
  if registration is null or exists (select 1 from public.community_profiles where user_id = new.id) then
    return new;
  end if;

  if new.email is distinct from login_name || '@community.hh-jianpu.invalid' then
    raise exception 'Invalid community account';
  end if;

  update public.community_invites
     set used_at = now()
   where code_hash = registration->>'invite_hash'
     and revoked_at is null and used_at is null;
  if not found then
    raise exception 'Invalid or used community invite';
  end if;

  insert into public.community_profiles (user_id, username, nickname)
    values (new.id, login_name, registration->>'nickname');
  return new;
end;
$$;

revoke all on function public.create_community_profile() from public, anon, authenticated;
-- Auth may assign admin-provided app metadata after inserting the user, within the same transaction.
create trigger create_community_profile after insert or update of raw_app_meta_data on auth.users
  for each row execute function public.create_community_profile();

create function public.get_community_profile() returns text
language sql stable security definer set search_path = ''
as $$
  select nickname from public.community_profiles where user_id = auth.uid();
$$;

create function public.update_community_nickname(new_nickname text) returns text
language sql security definer set search_path = ''
as $$
  update public.community_profiles set nickname = btrim(new_nickname)
  where user_id = auth.uid()
  returning nickname;
$$;

revoke all on function public.get_community_profile(), public.update_community_nickname(text)
  from public, anon, authenticated;
grant execute on function public.get_community_profile(), public.update_community_nickname(text)
  to authenticated;

create view public.community_score_feed with (security_barrier = true) as
  select score.id, score.title, score.source, score.version, score.updated_at, profile.nickname
  from public.community_scores score
  left join public.community_profiles profile on profile.user_id = score.owner_id;

revoke all on public.community_score_feed from public, anon, authenticated;
grant select on public.community_score_feed to anon, authenticated;

create or replace function public.publish_community_score(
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
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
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

commit;
