begin;

-- ============================================================
-- 「我的谱子」云存储：按社区账号私有同步曲谱
--
-- 每用户默认最多 50 首，后台可按用户在 community_personal_score_limits 覆盖。
-- 曲谱只通过 security definer RPC 按 auth.uid() 读写，不开放直接表访问。
-- 删除 / 移出使用墓碑区分：deleted 会同步删除其他设备本机副本，
-- released 只从云端移出，其他设备保留本机并转为仅本机。
-- ============================================================

create function public.community_cloud_score_default_limit()
returns integer
language sql
immutable
set search_path = ''
as $$
  select 50;
$$;

revoke all on function public.community_cloud_score_default_limit() from public, anon, authenticated;

create table public.community_personal_scores (
  user_id uuid not null references auth.users(id) on delete cascade,
  score_id text not null check (score_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  title text not null check (
    char_length(title) between 1 and 300
    and btrim(title) <> ''
    and title !~ '[[:cntrl:]]'
    and strpos(title, chr(8232)) = 0
    and strpos(title, chr(8233)) = 0
  ),
  source text not null check (octet_length(source) between 1 and 131072),
  source_hash text generated always as (public.community_source_hash(source)) stored,
  community jsonb check (
    community is null or (
      jsonb_typeof(community) = 'object'
      and octet_length(community::text) <= 4096
    )
  ),
  score_created_at bigint not null check (score_created_at between 946684800000 and 4102444800000),
  score_updated_at bigint not null check (score_updated_at between 946684800000 and 4102444800000),
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  server_updated_at timestamptz not null default now(),
  primary key (user_id, score_id)
);

create table public.community_personal_score_limits (
  user_id uuid primary key references auth.users(id) on delete cascade,
  max_scores integer not null check (max_scores between 0 and 1000),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

create table public.community_personal_score_tombstones (
  user_id uuid not null references auth.users(id) on delete cascade,
  score_id text not null check (score_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  kind text not null check (kind in ('deleted', 'released')),
  revision bigint not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  primary key (user_id, score_id)
);

create index community_personal_score_tombstones_user_created_idx
  on public.community_personal_score_tombstones (user_id, created_at);

alter table public.community_personal_scores enable row level security;
alter table public.community_personal_score_limits enable row level security;
alter table public.community_personal_score_tombstones enable row level security;

revoke all on
  public.community_personal_scores,
  public.community_personal_score_limits,
  public.community_personal_score_tombstones
  from public, anon, authenticated;

create function public.community_cloud_score_limit_for(p_user_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select limits.max_scores from public.community_personal_score_limits limits where limits.user_id = p_user_id),
    public.community_cloud_score_default_limit()
  );
$$;

revoke all on function public.community_cloud_score_limit_for(uuid) from public, anon, authenticated;

create function public.community_personal_score_json(
  entry public.community_personal_scores,
  include_source boolean
) returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'id', entry.score_id,
    'title', entry.title,
    'source_hash', entry.source_hash,
    'source', case when include_source then entry.source else null end,
    'community', entry.community,
    'created_at', entry.score_created_at,
    'updated_at', entry.score_updated_at,
    'revision', entry.revision,
    'server_updated_at', entry.server_updated_at
  );
$$;

revoke all on function public.community_personal_score_json(public.community_personal_scores, boolean)
  from public, anon, authenticated;

create function public.get_community_personal_scores(p_known_hashes jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  effective_limit integer;
  used_count integer;
  known jsonb := case
    when p_known_hashes is not null and jsonb_typeof(p_known_hashes) = 'object' then p_known_hashes
    else '{}'::jsonb
  end;
  rows jsonb;
  tombs jsonb;
begin
  if viewer is null
     or not exists (select 1 from public.community_profiles p where p.user_id = viewer) then
    raise exception 'Community account required' using errcode = '42501';
  end if;

  effective_limit := public.community_cloud_score_limit_for(viewer);
  select count(*) into used_count
    from public.community_personal_scores s
   where s.user_id = viewer;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', s.score_id,
      'title', s.title,
      'source_hash', s.source_hash,
      'source', case when (known->>s.score_id) is distinct from s.source_hash then s.source else null end,
      'community', s.community,
      'created_at', s.score_created_at,
      'updated_at', s.score_updated_at,
      'revision', s.revision,
      'server_updated_at', s.server_updated_at
    ) order by s.score_id), '[]'::jsonb)
    into rows
    from public.community_personal_scores s
   where s.user_id = viewer;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', t.score_id,
      'kind', t.kind,
      'revision', t.revision,
      'created_at', t.created_at
    ) order by t.score_id), '[]'::jsonb)
    into tombs
    from public.community_personal_score_tombstones t
   where t.user_id = viewer
     and t.created_at >= now() - interval '90 days';

  return jsonb_build_object(
    'limit', effective_limit,
    'default_limit', public.community_cloud_score_default_limit(),
    'used', used_count,
    'over_limit', used_count > effective_limit,
    'scores', rows,
    'tombstones', tombs
  );
end;
$$;

revoke all on function public.get_community_personal_scores(jsonb) from public, anon, authenticated;
grant execute on function public.get_community_personal_scores(jsonb) to authenticated;

create function public.push_community_personal_scores(p_changes jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  effective_limit integer;
  used_count integer;
  item record;
  op_text text;
  id_text text;
  base_rev bigint;
  existing public.community_personal_scores%rowtype;
  tomb public.community_personal_score_tombstones%rowtype;
  tomb_found boolean;
  new_title text;
  new_source text;
  new_community jsonb;
  new_created bigint;
  new_updated bigint;
  results jsonb := '[]'::jsonb;
begin
  if viewer is null
     or not exists (select 1 from public.community_profiles p where p.user_id = viewer) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if p_changes is null or jsonb_typeof(p_changes) <> 'array' then
    raise exception 'Invalid score changes' using errcode = '22023';
  end if;
  if jsonb_array_length(p_changes) > 500 then
    raise exception 'Too many score changes' using errcode = '22023';
  end if;

  -- 锁住当前用户资料行，串行化同一账号的并发推送，保证配额检查与写入原子。
  perform 1 from public.community_profiles p where p.user_id = viewer for update;
  effective_limit := public.community_cloud_score_limit_for(viewer);

  delete from public.community_personal_score_tombstones t
   where t.user_id = viewer
     and t.created_at < now() - interval '90 days';

  -- 先处理删除 / 移出，释放额度后再处理上传。
  for item in select value from jsonb_array_elements(p_changes) loop
    if jsonb_typeof(item.value) <> 'object' then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', null, 'op', null, 'status', 'invalid', 'reason', 'invalid_item'
      ));
      continue;
    end if;

    op_text := item.value->>'op';
    id_text := item.value->>'id';
    if op_text is null or op_text not in ('upsert', 'delete', 'release') then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', op_text, 'status', 'invalid', 'reason', 'invalid_op'
      ));
      continue;
    end if;
    if op_text = 'upsert' then
      continue;
    end if;
    if id_text is null or id_text !~ '^[A-Za-z0-9_-]{1,128}$' then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', op_text, 'status', 'invalid', 'reason', 'invalid_id'
      ));
      continue;
    end if;

    if item.value ? 'base_revision'
       and item.value->'base_revision' is not null
       and item.value->'base_revision' <> 'null'::jsonb then
      if jsonb_typeof(item.value->'base_revision') <> 'number'
         or (item.value->>'base_revision') !~ '^[0-9]{1,18}$' then
        results := results || jsonb_build_array(jsonb_build_object(
          'id', id_text, 'op', op_text, 'status', 'invalid', 'reason', 'invalid_base_revision'
        ));
        continue;
      end if;
      base_rev := (item.value->>'base_revision')::bigint;
    else
      base_rev := 0;
    end if;

    select * into existing
      from public.community_personal_scores s
     where s.user_id = viewer and s.score_id = id_text
     for update;
    if not found then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', op_text, 'status', 'unchanged'
      ));
      continue;
    end if;
    if base_rev = 0 or base_rev <> existing.revision then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text,
        'op', op_text,
        'status', 'conflict',
        'row', public.community_personal_score_json(existing, true)
      ));
      continue;
    end if;

    delete from public.community_personal_scores s
     where s.user_id = viewer and s.score_id = id_text;
    insert into public.community_personal_score_tombstones (user_id, score_id, kind, revision)
      values (viewer, id_text, case when op_text = 'delete' then 'deleted' else 'released' end, existing.revision)
      on conflict (user_id, score_id) do update
        set kind = excluded.kind,
            revision = excluded.revision,
            created_at = now();
    results := results || jsonb_build_array(jsonb_build_object(
      'id', id_text,
      'op', op_text,
      'status', 'applied',
      'tombstone', case when op_text = 'delete' then 'deleted' else 'released' end
    ));
  end loop;

  -- 再处理上传 / 更新；更新已有条目不受额度限制，新增条目必须还有空位。
  for item in select value from jsonb_array_elements(p_changes) loop
    if jsonb_typeof(item.value) <> 'object' or item.value->>'op' is distinct from 'upsert' then
      continue;
    end if;

    id_text := item.value->>'id';
    if id_text is null or id_text !~ '^[A-Za-z0-9_-]{1,128}$' then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_id'
      ));
      continue;
    end if;

    if jsonb_typeof(item.value->'title') is distinct from 'string' then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_title'
      ));
      continue;
    end if;
    new_title := item.value->>'title';
    if char_length(new_title) not between 1 and 300
       or btrim(new_title) = ''
       or new_title ~ '[[:cntrl:]]'
       or strpos(new_title, chr(8232)) > 0
       or strpos(new_title, chr(8233)) > 0 then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_title'
      ));
      continue;
    end if;

    if jsonb_typeof(item.value->'source') is distinct from 'string' then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_source'
      ));
      continue;
    end if;
    new_source := item.value->>'source';
    if octet_length(new_source) not between 1 and 131072 then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_source'
      ));
      continue;
    end if;

    if item.value ? 'community'
       and item.value->'community' is not null
       and item.value->'community' <> 'null'::jsonb then
      if jsonb_typeof(item.value->'community') <> 'object'
         or octet_length((item.value->'community')::text) > 4096 then
        results := results || jsonb_build_array(jsonb_build_object(
          'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_community'
        ));
        continue;
      end if;
      new_community := item.value->'community';
    else
      new_community := null;
    end if;

    if jsonb_typeof(item.value->'created_at') is distinct from 'number'
       or jsonb_typeof(item.value->'updated_at') is distinct from 'number'
       or (item.value->>'created_at') !~ '^[0-9]{12,13}$'
       or (item.value->>'updated_at') !~ '^[0-9]{12,13}$' then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_timestamp'
      ));
      continue;
    end if;
    new_created := (item.value->>'created_at')::bigint;
    new_updated := (item.value->>'updated_at')::bigint;
    if new_created not between 946684800000 and 4102444800000
       or new_updated not between 946684800000 and 4102444800000 then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_timestamp'
      ));
      continue;
    end if;

    if item.value ? 'base_revision'
       and item.value->'base_revision' is not null
       and item.value->'base_revision' <> 'null'::jsonb then
      if jsonb_typeof(item.value->'base_revision') <> 'number'
         or (item.value->>'base_revision') !~ '^[0-9]{1,18}$' then
        results := results || jsonb_build_array(jsonb_build_object(
          'id', id_text, 'op', 'upsert', 'status', 'invalid', 'reason', 'invalid_base_revision'
        ));
        continue;
      end if;
      base_rev := (item.value->>'base_revision')::bigint;
    else
      base_rev := 0;
    end if;

    select * into existing
      from public.community_personal_scores s
     where s.user_id = viewer and s.score_id = id_text
     for update;

    if found then
      if existing.title = new_title
         and existing.source = new_source
         and existing.community is not distinct from new_community
         and existing.score_created_at = new_created
         and existing.score_updated_at = new_updated then
        results := results || jsonb_build_array(jsonb_build_object(
          'id', id_text, 'op', 'upsert', 'status', 'unchanged', 'revision', existing.revision
        ));
        continue;
      end if;
      if base_rev <> existing.revision then
        results := results || jsonb_build_array(jsonb_build_object(
          'id', id_text,
          'op', 'upsert',
          'status', 'conflict',
          'row', public.community_personal_score_json(existing, true)
        ));
        continue;
      end if;

      update public.community_personal_scores s
         set title = new_title,
             source = new_source,
             community = new_community,
             score_created_at = new_created,
             score_updated_at = new_updated,
             revision = s.revision + 1,
             server_updated_at = now()
       where s.user_id = viewer and s.score_id = id_text
       returning * into existing;
      delete from public.community_personal_score_tombstones t
       where t.user_id = viewer and t.score_id = id_text;
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text,
        'op', 'upsert',
        'status', 'applied',
        'revision', existing.revision,
        'server_updated_at', existing.server_updated_at
      ));
      continue;
    end if;

    if base_rev <> 0 then
      select * into tomb
        from public.community_personal_score_tombstones t
       where t.user_id = viewer and t.score_id = id_text;
      tomb_found := found;
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text,
        'op', 'upsert',
        'status', 'conflict',
        'row', null,
        'tombstone', case when tomb_found then tomb.kind else null end
      ));
      continue;
    end if;

    select count(*) into used_count
      from public.community_personal_scores s
     where s.user_id = viewer;
    if used_count >= effective_limit then
      results := results || jsonb_build_array(jsonb_build_object(
        'id', id_text, 'op', 'upsert', 'status', 'quota_exceeded'
      ));
      continue;
    end if;

    insert into public.community_personal_scores (
      user_id, score_id, title, source, community, score_created_at, score_updated_at
    ) values (
      viewer, id_text, new_title, new_source, new_community, new_created, new_updated
    )
    returning * into existing;
    delete from public.community_personal_score_tombstones t
     where t.user_id = viewer and t.score_id = id_text;
    results := results || jsonb_build_array(jsonb_build_object(
      'id', id_text,
      'op', 'upsert',
      'status', 'applied',
      'revision', existing.revision,
      'server_updated_at', existing.server_updated_at
    ));
  end loop;

  select count(*) into used_count
    from public.community_personal_scores s
   where s.user_id = viewer;

  return jsonb_build_object(
    'limit', effective_limit,
    'default_limit', public.community_cloud_score_default_limit(),
    'used', used_count,
    'over_limit', used_count > effective_limit,
    'results', results
  );
end;
$$;

revoke all on function public.push_community_personal_scores(jsonb) from public, anon, authenticated;
grant execute on function public.push_community_personal_scores(jsonb) to authenticated;

-- ============================================================
-- 管理后台：用户列表补充云同步用量与上限，并支持按用户设置上限
-- ============================================================

create or replace function public.admin_list_community_users(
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
  from public.community_profiles p
  join auth.users u on u.id = p.user_id
  where term = ''
     or strpos(lower(p.username), term) > 0
     or strpos(lower(p.nickname), term) > 0;

  select coalesce(jsonb_agg(item order by created_at desc, username), '[]'::jsonb) into rows
  from (
    select
      jsonb_build_object(
        'user_id', p.user_id,
        'username', p.username,
        'nickname', p.nickname,
        'avatar_url', p.avatar_url,
        'created_at', u.created_at,
        'last_sign_in_at', u.last_sign_in_at,
        'score_count', (select count(*) from public.community_scores s where s.owner_id = p.user_id),
        'hidden_score_count', (select count(*) from public.community_scores s where s.owner_id = p.user_id and s.hidden_at is not null),
        'cloud_score_count', (select count(*) from public.community_personal_scores cs where cs.user_id = p.user_id),
        'cloud_score_limit', coalesce(l.max_scores, public.community_cloud_score_default_limit()),
        'cloud_score_limit_custom', l.user_id is not null,
        'is_admin', exists (select 1 from product_analytics.maintainers m where m.user_id = p.user_id)
      ) as item,
      u.created_at,
      p.username
    from public.community_profiles p
    join auth.users u on u.id = p.user_id
    left join public.community_personal_score_limits l on l.user_id = p.user_id
    where term = ''
       or strpos(lower(p.username), term) > 0
       or strpos(lower(p.nickname), term) > 0
    order by u.created_at desc, p.username
    limit lim offset off
  ) page;

  return jsonb_build_object(
    'total', total,
    'rows', rows,
    'default_cloud_score_limit', public.community_cloud_score_default_limit()
  );
end;
$$;

revoke all on function public.admin_list_community_users(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_community_users(text, integer, integer) to authenticated;

create function public.admin_update_community_cloud_score_limit(
  target_user uuid,
  new_limit integer
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  effective_limit integer;
  is_custom boolean;
  used_count integer;
begin
  if target_user is null
     or not exists (select 1 from public.community_profiles p where p.user_id = target_user) then
    raise exception 'Community user not found' using errcode = 'P0002';
  end if;

  if new_limit is null then
    delete from public.community_personal_score_limits l where l.user_id = target_user;
  else
    if new_limit < 0 or new_limit > 1000 then
      raise exception 'Invalid cloud score limit' using errcode = '22023';
    end if;
    insert into public.community_personal_score_limits (user_id, max_scores, updated_at, updated_by)
      values (target_user, new_limit, now(), actor)
      on conflict (user_id) do update
        set max_scores = excluded.max_scores,
            updated_at = now(),
            updated_by = excluded.updated_by;
  end if;

  select
    public.community_cloud_score_limit_for(target_user),
    exists (select 1 from public.community_personal_score_limits l where l.user_id = target_user),
    (select count(*) from public.community_personal_scores cs where cs.user_id = target_user)
    into effective_limit, is_custom, used_count;

  return jsonb_build_object(
    'user_id', target_user,
    'cloud_score_count', used_count,
    'cloud_score_limit', effective_limit,
    'cloud_score_limit_custom', is_custom,
    'default_cloud_score_limit', public.community_cloud_score_default_limit()
  );
end;
$$;

revoke all on function public.admin_update_community_cloud_score_limit(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.admin_update_community_cloud_score_limit(uuid, integer)
  to authenticated;

notify pgrst, 'reload schema';

commit;
