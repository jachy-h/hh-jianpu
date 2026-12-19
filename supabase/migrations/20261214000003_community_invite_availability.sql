begin;

-- 只返回调用方传入哈希的可用状态，不暴露整张邀请码表。
create function public.community_invite_availability(p_hashes text[])
returns table (code_hash text, available boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  requested text[];
begin
  if p_hashes is null or cardinality(p_hashes) > 20 then
    raise exception 'Invalid invite hash batch' using errcode = '22023';
  end if;

  select array_agg(distinct lower(hash))
    into requested
    from unnest(p_hashes) as hash
   where hash ~ '^[0-9a-fA-F]{64}$';

  return query
  select h.code_hash,
         exists (
           select 1 from public.community_invites i
            where i.code_hash = h.code_hash
              and i.used_at is null and i.revoked_at is null
         )
    from unnest(coalesce(requested, '{}'::text[])) as h(code_hash);
end;
$$;

revoke all on function public.community_invite_availability(text[])
  from public, anon, authenticated;
grant execute on function public.community_invite_availability(text[])
  to anon, authenticated;

commit;
