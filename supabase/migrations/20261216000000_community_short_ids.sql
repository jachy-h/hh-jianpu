begin;

-- 社区短码：c_ + 8 位 36 进制毫秒时间戳 + 至少 4 位 36 进制自增序号。
create or replace function public.to_base36(value bigint)
returns text
language plpgsql immutable strict set search_path = ''
as $$
declare
  alphabet constant text := '0123456789abcdefghijklmnopqrstuvwxyz';
  remaining bigint := value;
  result text := '';
  digit integer;
begin
  if remaining < 0 then
    raise exception 'value must be non-negative' using errcode = '22023';
  end if;
  loop
    digit := (remaining % 36)::integer;
    result := substr(alphabet, digit + 1, 1) || result;
    remaining := remaining / 36;
    exit when remaining = 0;
  end loop;
  return result;
end;
$$;

create or replace function public.community_short_id(created_at timestamptz, seq bigint)
returns text
language sql immutable strict set search_path = ''
as $$
  select 'c_'
    || lpad(public.to_base36(floor(extract(epoch from $1) * 1000)::bigint), 8, '0')
    || lpad(public.to_base36($2), 4, '0');
$$;

create sequence public.community_scores_short_seq;
alter table public.community_scores add column short_seq bigint;
alter table public.community_scores add column short_id text;

with ordered as (
  select id, row_number() over (order by created_at, id) as seq
  from public.community_scores
)
update public.community_scores score
   set short_seq = ordered.seq
  from ordered
 where score.id = ordered.id;

alter table public.community_scores
  alter column short_seq set default nextval('public.community_scores_short_seq'::regclass);
alter table public.community_scores alter column short_seq set not null;
select setval(
  'public.community_scores_short_seq',
  coalesce((select max(short_seq) from public.community_scores), 0) + 1,
  false
);
revoke all on sequence public.community_scores_short_seq from public, anon, authenticated;

update public.community_scores
   set short_id = public.community_short_id(created_at, short_seq);
alter table public.community_scores alter column short_id set not null;
create unique index community_scores_short_id_key on public.community_scores (short_id);

create or replace function public.set_community_score_short_id()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.short_id is null then
    new.short_id := public.community_short_id(new.created_at, new.short_seq);
  end if;
  return new;
end;
$$;

create trigger community_scores_set_short_id
before insert on public.community_scores
for each row execute function public.set_community_score_short_id();

revoke all on function public.set_community_score_short_id() from public, anon, authenticated;

create or replace view public.community_score_feed with (security_barrier = true) as
  select score.id, score.title, score.source, score.version, score.updated_at,
         profile.nickname, score.short_id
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
    select * into entry from public.community_scores where title_key = lower(new_title collate 'C');
    if not found then
      return jsonb_build_object('status', 'missing');
    end if;
    outcome := case when entry.owner_id = publisher and entry.request_id = submission_id
      then 'published' else 'conflict' end;
  end if;

  return jsonb_build_object(
    'status', outcome, 'id', entry.id, 'short_id', entry.short_id, 'title', entry.title,
    'version', entry.version, 'updated_at', entry.updated_at,
    'can_overwrite', entry.owner_id = publisher
  );
end;
$$;

revoke all on function public.publish_community_score(text, text, uuid, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.publish_community_score(text, text, uuid, uuid, integer)
  to authenticated;

commit;
