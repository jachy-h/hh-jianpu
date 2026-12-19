-- Run after the rating removal migration. Read-only checks, rolled back.
begin;

do $$
begin
  assert to_regclass('public.community_score_ratings') is null;
  assert to_regclass('public.community_score_rating_summary') is null;
  assert to_regprocedure('public.rate_community_score(uuid,text,text,numeric,numeric,numeric,numeric,numeric,numeric)') is null;
  assert to_regprocedure('public.get_community_score_rating(text,text)') is null;
  assert to_regprocedure('public.valid_community_rating_score(numeric)') is null;
  assert to_regprocedure('public.community_rating_instrument_key(text)') is null;
  assert to_regprocedure('public.delete_community_score(uuid)') is not null;
  assert exists (
    select 1
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'publish_community_score'
  );
end;
$$;

rollback;
