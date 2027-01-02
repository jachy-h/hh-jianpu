begin;

-- ============================================================
-- v0.54.0 社区邮箱直接注册
--
-- 1. 新账号允许直接使用真实邮箱建档，不再核销邀请码；旧邀请分支暂时保留供过渡期使用。
-- 2. 新增轻量认证限流表与计数函数（仅 service_role 可调用），用于注册与修改登录邮箱。
-- 3. 管理后台用户列表补充邮箱并支持按邮箱搜索。
-- ============================================================

create table public.community_auth_rate_limits (
  scope text not null check (scope in ('register_ip', 'register_global', 'update_email_ip', 'update_email_user')),
  key_hash text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null,
  count integer not null default 0 check (count >= 0),
  primary key (scope, key_hash, window_start)
);

alter table public.community_auth_rate_limits enable row level security;
revoke all on public.community_auth_rate_limits from public, anon, authenticated;
grant select, insert, update, delete on public.community_auth_rate_limits to service_role;

create function public.consume_community_auth_rate_limit(
  p_scope text,
  p_key_hash text,
  p_window_start timestamptz,
  p_limit integer
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_count integer;
begin
  if p_scope not in ('register_ip', 'register_global', 'update_email_ip', 'update_email_user')
     or p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$'
     or p_window_start is null
     or p_limit is null or p_limit < 1 or p_limit > 100000 then
    raise exception 'Invalid rate limit request' using errcode = '22023';
  end if;

  delete from public.community_auth_rate_limits
   where window_start < p_window_start - interval '2 days';

  insert into public.community_auth_rate_limits (scope, key_hash, window_start, count)
  values (p_scope, p_key_hash, p_window_start, 1)
  on conflict (scope, key_hash, window_start)
  do update set count = public.community_auth_rate_limits.count + 1
  returning count into current_count;

  return current_count <= p_limit;
end;
$$;

revoke all on function public.consume_community_auth_rate_limit(text, text, timestamptz, integer)
  from public, anon, authenticated;
grant execute on function public.consume_community_auth_rate_limit(text, text, timestamptz, integer)
  to service_role;

create or replace function public.create_community_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  registration jsonb := new.raw_app_meta_data->'community_registration';
  login_name text := registration->>'username';
  nickname_value text := coalesce(nullif(btrim(registration->>'nickname'), ''), login_name);
begin
  if registration is null or exists (select 1 from public.community_profiles where user_id = new.id) then
    return new;
  end if;

  if registration ? 'invite_hash' then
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
  else
    if registration->>'method' is distinct from 'email'
       or new.email is null
       or btrim(new.email) = ''
       or lower(new.email) like '%@community.hh-jianpu.invalid' then
      raise exception 'Invalid community account';
    end if;
  end if;

  insert into public.community_profiles (user_id, username, nickname)
    values (new.id, login_name, nickname_value);
  return new;
end;
$$;

revoke all on function public.create_community_profile() from public, anon, authenticated;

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
     or strpos(lower(p.nickname), term) > 0
     or strpos(lower(coalesce(u.email, '')), term) > 0;

  select coalesce(jsonb_agg(item order by created_at desc, username), '[]'::jsonb) into rows
  from (
    select
      jsonb_build_object(
        'user_id', p.user_id,
        'username', p.username,
        'nickname', p.nickname,
        'email', u.email,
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
       or strpos(lower(coalesce(u.email, '')), term) > 0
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

commit;
