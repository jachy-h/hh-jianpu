begin;

-- ============================================================
-- 我分享的曲谱：仅发布者本人可更新标签，不改源码与版本号
-- ============================================================

create or replace function public.update_my_community_score_tags(
  target_id uuid,
  new_tags text[] default '{}'
) returns text[]
language plpgsql security definer set search_path = ''
as $$
declare
  publisher uuid := auth.uid();
  raw_tag text;
  clean_tag text;
  cleaned_tags text[] := '{}'::text[];
  updated_tags text[];
begin
  if publisher is null or not exists (
    select 1 from public.community_profiles where user_id = publisher
  ) then
    raise exception 'Community account required' using errcode = '42501';
  end if;
  if target_id is null then
    raise exception 'Invalid community score' using errcode = '22023';
  end if;

  foreach raw_tag in array coalesce(new_tags, '{}'::text[]) loop
    clean_tag := btrim(raw_tag);
    if clean_tag is null or char_length(clean_tag) < 1 or char_length(clean_tag) > 20
       or clean_tag ~ '[[:cntrl:]]' then
      raise exception 'Invalid community tag' using errcode = '22023';
    end if;
    if not clean_tag = any(cleaned_tags) then
      cleaned_tags := array_append(cleaned_tags, clean_tag);
    end if;
  end loop;
  if cardinality(cleaned_tags) > 5 then
    raise exception 'Too many community tags' using errcode = '22023';
  end if;

  update public.community_scores
     set tags = cleaned_tags
   where id = target_id and owner_id = publisher
  returning tags into updated_tags;

  if not found then
    return null;
  end if;
  return updated_tags;
end;
$$;

revoke all on function public.update_my_community_score_tags(uuid, text[])
  from public, anon, authenticated;
grant execute on function public.update_my_community_score_tags(uuid, text[])
  to authenticated;

commit;
