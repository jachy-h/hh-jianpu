begin;

-- 用户名登录解析 Edge Function 的限流作用域。
alter table public.community_auth_rate_limits
  drop constraint if exists community_auth_rate_limits_scope_check;

alter table public.community_auth_rate_limits
  add constraint community_auth_rate_limits_scope_check
  check (scope in (
    'register_ip', 'register_global',
    'update_email_ip', 'update_email_user',
    'login_ip', 'login_user'
  ));

create or replace function public.consume_community_auth_rate_limit(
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
  if p_scope not in (
      'register_ip', 'register_global',
      'update_email_ip', 'update_email_user',
      'login_ip', 'login_user'
    )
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

commit;
