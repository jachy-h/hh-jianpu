begin;

-- ============================================================
-- 公开曲谱视图恢复分享人昵称
-- ============================================================

drop view public.community_score_feed;

create view public.community_score_feed with (security_barrier = true) as
  select
    score.id,
    score.title,
    score.source,
    score.version,
    to_char(score.updated_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as updated_at,
    profile.nickname,
    score.short_id,
    score.tags,
    score.source_hash,
    to_char(score.created_at at time zone 'Asia/Shanghai', 'YYYY-MM-DD') as created_at
  from public.community_scores score
  left join public.community_profiles profile on profile.user_id = score.owner_id
  where score.hidden_at is null;

revoke all on public.community_score_feed from public, anon, authenticated;
grant select on public.community_score_feed to anon, authenticated;

commit;
