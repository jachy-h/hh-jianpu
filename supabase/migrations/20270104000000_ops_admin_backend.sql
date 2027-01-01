begin;

-- ============================================================
-- 运营后台：管理员权限、示例曲谱配置、社区用户与曲谱管理
--
-- 管理员白名单沿用 product_analytics.maintainers，并要求同时是社区账号。
-- 所有管理 RPC 仅授权 authenticated，内部校验管理员身份。
-- 示例曲谱公开只读 RPC 供 hh-jianpu 启动时读取，读取失败时站点回退内置资源。
-- ============================================================

create table public.example_scores (
  score_id text primary key check (score_id ~ '^l_[0-9a-z]{12}$'),
  name text not null check (
    name = btrim(name)
    and char_length(name) between 1 and 120
    and name !~ '[[:cntrl:]]'
    and strpos(name, chr(8232)) = 0
    and strpos(name, chr(8233)) = 0
  ),
  attribution text check (
    attribution is null or (
      attribution = btrim(attribution)
      and char_length(attribution) between 1 and 200
      and attribution !~ '[[:cntrl:]]'
      and strpos(attribution, chr(8232)) = 0
      and strpos(attribution, chr(8233)) = 0
    )
  ),
  source text not null check (octet_length(source) between 1 and 131072),
  sort_order integer not null default 100 check (sort_order between 0 and 100000),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

alter table public.example_scores enable row level security;
revoke all on public.example_scores from public, anon, authenticated;

-- 内置示例曲谱首次迁移时写入配置表；已存在时保留后台修改。
insert into public.example_scores (score_id, name, attribution, source, sort_order, enabled) values
  (E'l_mxpsrp0ssfs7', E'上下双声部', null, E'---\n标题：上下双声部练习\n调号：C\n拍号：4/4\n速度：120\n声部：upper=旋律, lower=伴奏\n---\n\nQ[upper] 3/5/ 7/1''/ 1'' - | 2/4/ 6/1''/ 2'' - |\nQ[lower] 1 0 0 1 | 6, 0 0 2 |\n\nQ[upper] 3 5 7 - | (1'' - 7 5) |\nQ[lower] 1 0 0 1 | 1, - - - |', 10, true),
  (E'l_mxpsrp0s4c7f', E'小星星', E'法国民歌 / Jane Taylor（公版）', E'---\n标题：小星星\n调号：C\n拍号：4/4\n速度：120\n作曲：法国民歌\n作词：Jane Taylor\n来源：法国歌曲\n// 这是一首经典的儿童歌曲\n---\n\nQ 1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - |\nC 一 闪 一 闪 亮 晶 晶 满 天 都 是 小 星 星\nQ 5 5 4 4 | 3 3 2 - | 5 5 4 4 | 3 3 2 - |\nC 挂 在 天 上 放 光 明 好 像 许 多 小 眼 睛\nQ 1 1 5 5 | 6 6 5 - | 4 4 3 3 | 2 2 1 - |\nC 一 闪 一 闪 亮 晶 晶 满 天 都 是 小 星 星', 20, true),
  (E'l_mxpsrp0s58bg', E'生日快乐', null, E'---\n标题：生日快乐\n调号：F\n拍号：3/4\n速度：100\n---\n\nQ 0 0 5,/5,/ |  6, 5, 1 | 7, -  5,/5,/ |\nC 祝 你 生 日 快 乐 祝 你\nQ 6, 5, 2 | 1 - 5,/5,/ | 5 3 1 |\nC 生日快乐 祝你生日快\nQ (7, 6,) 4/4/ | 3 1 2 | 1 - - ||\nC 乐 祝你生日快乐\n', 30, true),
  (E'l_mxpsrp0t5e5c', E'欢乐颂', null, E'---\n标题：欢乐颂\n调号：C\n拍号：4/4\n速度：108\n---\n\n3 3 4 5 | 5 4 3 2 | 1 1 2 3 | 3 2 2 - |\n3 3 4 5 | 5 4 3 2 | 1 1 2 3 | 2 1 1 - |', 40, true),
  (E'l_mxpsrp0ttoie', E'圆滑线/同音连线示例', null, E'---\n标题：圆滑线/同音连线示例\n调号：C\n拍号：4/4\n速度：80\n---\n\n| 5 (3/5/) 1'' - | 6 (1'' 1'') 5 | 5 (1/2/) 3 (2/1/) |\n\n| 2 - - - | 5 (3/5/) (1''. 7/) | 6 1'' (1'') - |\n\n| 5 (2/3/) 4. 7,/ | 1 - - - |\n', 50, true),
  (E'l_mxpsrp0t0swy', E'八度示例', null, E'---\n标题：八度示例\n调号：C\n拍号：4/4\n速度：120\n---\n\n5,, 6,, 1, 2, | 3, 0  5 6 | 1'' 2'' 3'' 0 |  5'' 6'' 1'''' 2'''' | 3'''' 0 0 0 |', 60, true),
  (E'l_mxpsrp0tx50l', E'换气记号示例', null, E'---\n标题：换气记号示例\n调号：C\n拍号：4/4\n速度：120\n---\n\n1 2 3 4 | 5 6 v 0/6/ 7 | ''1 ''2 v ''3 ''4 | 5 4 3 2 | 1 - v 7, - |', 70, true),
  (E'l_mxpsrp0tqtc4', E'倚音示例', null, E'---\n标题：倚音示例\n调号：C\n拍号：4/4\n速度：100\n---\n\n^4// 5 - - - | ^6/ 5 - - - | ^''1// 7 - 6 5 | ^3// 4 - ^2/ 3 - |', 80, true),
  (E'l_mxpsrp0t352i', E'波音示例', null, E'---\n标题：波音示例\n调号：C\n拍号：4/4\n速度：100\n---\n\n~5 - - - | ~~5 - - - | ~5, - - - | ~''1 - ~6 - |', 90, true),
  (E'l_mxpsrp0tzit2', E'变拍号示例', null, E'---\n标题：变拍练习\n调号：C\n拍号：4/4\n速度：90\n---\n\nQ 1 2 3 4 | 5 4 3 2 |\n@3/4@ 1 3 5 | 5 4 3 |\n@4/4@ 2 3 4 5 | 1 - - - ||', 100, true),
  (E'l_nrsry0000002', E'两只老虎', E'法国民歌《Frère Jacques》· 传统中文词（公版）', E'---\n标题：两只老虎\n调号：C\n拍号：4/4\n速度：100\n作曲：法国民歌\n来源：公版儿歌\n---\n\nQ 1 2 3 1 | 1 2 3 1 | 3 4 5 - | 3 4 5 - |\nC 两 只 老 虎 两 只 老 虎 跑 得 快 跑 得 快\nQ 5/6/ 5/4/ 3 1 | 5/6/ 5/4/ 3 1 | 1 5, 1 - | 1 5, 1 - ||\nC 一 只 没 有 眼 睛 一 只 没 有 尾 巴 真 奇 怪 真 奇 怪', 110, true),
  (E'l_nrsry0000005', E'茉莉花', E'江苏民歌《茉莉花》（传统民歌，公版）', E'---\n标题：茉莉花\n调号：C\n拍号：4/4\n速度：72\n来源：江苏民歌（公版）\n---\n\nQ 3 3 5 6 | 1'' 1'' 6 5 | 5 6 5 3 | 5 3 2 - |\nC 好 一 朵 美 丽 的 茉 莉 花 好 一 朵 美 丽 的 茉 莉 花\nQ 3 3 5 6 | 1'' 1'' 6 5 | 5 6 5 3 | 5 3 2 - ||\nC 芬 芳 美 丽 满 枝 桠 芬 芳 美 丽 满 枝 桠', 120, true),
  (E'l_nrsry0000006', E'玛丽有只小羊羔', E'Sarah Josepha Hale / Lowell Mason《Mary Had a Little Lamb》（公版）', E'---\n标题：玛丽有只小羊羔\n调号：C\n拍号：4/4\n速度：88\n作曲：Lowell Mason\n来源：公版儿歌\n---\n\nQ 3 2 1 2 | 3 3 3 - | 2 2 2 - | 3 5 5 - |\nC 玛 丽 有 只 小 羊 羔 小 羊 羔 小 羊 羔 玛 丽 有\nQ 3 2 1 2 | 3 3 3 3 | 2 2 3 2 | 1 - - - ||\nC 只 小 羊 羔 毛 白 如 雪 毛 白 如 雪 毛 白 如 雪 _ _', 130, true),
  (E'l_nrsry0000007', E'铃儿响叮当', E'James Lord Pierpont《Jingle Bells》（公版）', E'---\n标题：铃儿响叮当\n调号：C\n拍号：4/4\n速度：108\n作曲：James Lord Pierpont\n来源：公版儿歌\n---\n\nQ 3 3 3 - | 3 3 3 - | 3 5 1 2 | 3 - - - |\nC 叮 叮 当 叮 叮 当 铃 儿 响 叮 当\nQ 4 4 4 4 | 4 3 3 3 | 5 5 4 2 | 1 - - - ||\nC 我 们 滑 雪 多 快 乐 我 们 坐 在 雪 橇 上', 140, true),
  (E'l_mxpsrp0uetfg', E'圣诞快乐劳伦斯先生', null, E'---\n标题：圣诞快乐劳伦斯先生\n调号：C\n拍号：4/4\n---\n\nQ 2/3/ 2/6,/ 2 - | 0 2/3/ 2/3/ 5/3/ | 2/3/ 2/6,/ 1 - | 0 1'' 7/5/ 3 |\nQ 2/3/ 2/6,/ 2 - | 0 2/3/ 2/3/ 5/3/ | 2/3/ 2/1/ (6, - | 6,) - 0 0 |\nQ 2/3/ 2/6,/ 2 - | 0 2/3/ 2/3/ 5/3/ | 2/3/ 2/6,/ 1 - | 0 1'' 7/5/ 3 |\nQ 2/3/ 2/6,/ 2 - | 0 2/3/ 2/3/ 5/3/ | 2/3/ 2/1/ (6, - | 6,) - 0 0 |', 150, true),
  (E'l_mxpsrp0u4n19', E'沧海一声笑', null, E'---\n标题：沧海一声笑\n调号：A\n拍号：4/4\n词曲：黄霑\n速度：69\n---\n\nQ (5//6//1''//2''// 5''/2''/ 5//6//1''//2''// 5'')  ||: 6./5// 3/2/ 1 - |\nC _ _ _ _ _ _ _ _ _ _ _ 沧海一声笑\n\nQ 3./2// 1/6,/ 5, - | (5,./6,//) (5,./6,//) (1./2//) (3/5/) | (6./5//) (3//2//1/) 2 - |\nC 滔滔两岸潮，  浮_沉_随_浪_记_今__朝，\n\nQ 6/(6//5// 3/2/) 1 - | 3./2// 1/6,/ 5, - | (5,./6,//) (5,./6,// 1./)2// 3/5/ |\nC 苍天___笑， 纷纷世上潮， 谁_负__谁胜出\n\nQ (6./5//) (3//2//1/) 2 - | 6/(6//5// 3/2/) 1 - | (3./2//) (1/6,/) 5, - |\nC 天_知__晓，  江山___笑， 烟_雨_遥\n\nQ 5,./6,// 5,/.6,// 1./2// 3/5/ | (6./5//) (3//2//1/) 2 - | 6/(6//5// 3/2/) 1 - |\nC 涛浪淘尽， 红尘俗世知_多__少， 清风___笑\n\nQ (3./2//) 1/6,/ 5, - | (5,/.6,//) (5,./6,//) (1./2//) 3/5/ | (6./5//) (3//2//1/) 1 - :||\nC 竟_若寂寥， 豪_情_还_剩了一_襟_晚照', 160, true),
  (E'l_mxpsrp0uow3a', E'爱尔兰画眉', null, E'---\n标题：爱尔兰画眉\n调号：C\n拍号：4/4\n速度：72\n来源：哈哈简谱\n---\n\nQ 0 0 0 (1/2/) | 3 (2/1/) 2 v (3/5/) | 6 - 5 v (1''/5/) | 6 (5/3/) 2 (1/2/) | 3 - - v (1/2/) | 3 (2/1/) 2 v (3/5/) | 6 - 5 v (1''/5/) | 6 (5/3/) (2. 1/) | 1 - - v 5 |\nQ 1'' (7/5/) 6 (1''/6/) | 7 - 5 v (3/5/) | 6 (5/3/) (5/6/) (1''/2''/) | 3'' - - v 5 | 1'' (7/5/) 6 (1''/6/) | 7 - 5 v (3/5/) | 6 (5/3/) (5/6/) (1''/2''/) | 1'' - - v (1/2/) |\nQ 3 (2/1/) 2 v (3/5/) | 6 - 5 v (1''/5/) | 6 (5/3/) 2 (1/2/) | 3 - - v (1/2/) | 3 (2/1/) 2 v (3/5/) | 6 - 5 v (1''/5/) | 6 (5/3/) (2. 1/) | 1 - - - ||', 170, true)
on conflict (score_id) do nothing;

-- 首个管理员：社区用户名 jachy；后续可在后台「社区用户」中增删管理员。
insert into product_analytics.maintainers (user_id)
select user_id from public.community_profiles where username = 'jachy'
on conflict (user_id) do nothing;

create function public.admin_require_access() returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := auth.uid();
begin
  if actor is null
     or not exists (select 1 from product_analytics.maintainers m where m.user_id = actor)
     or not exists (select 1 from public.community_profiles p where p.user_id = actor) then
    raise exception 'Admin access required' using errcode = '42501';
  end if;
  return actor;
end;
$$;

revoke all on function public.admin_require_access() from public, anon, authenticated;

create function public.admin_me() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  profile public.community_profiles%rowtype;
begin
  select * into profile from public.community_profiles where user_id = actor;
  return jsonb_build_object(
    'user_id', actor,
    'username', profile.username,
    'nickname', profile.nickname,
    'avatar_url', profile.avatar_url,
    'is_admin', true
  );
end;
$$;

revoke all on function public.admin_me() from public, anon, authenticated;
grant execute on function public.admin_me() to authenticated;

-- ============================================================
-- 管理员：社区用户
-- ============================================================

create function public.admin_list_community_users(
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
        'is_admin', exists (select 1 from product_analytics.maintainers m where m.user_id = p.user_id)
      ) as item,
      u.created_at,
      p.username
    from public.community_profiles p
    join auth.users u on u.id = p.user_id
    where term = ''
       or strpos(lower(p.username), term) > 0
       or strpos(lower(p.nickname), term) > 0
    order by u.created_at desc, p.username
    limit lim offset off
  ) page;

  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

revoke all on function public.admin_list_community_users(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_community_users(text, integer, integer) to authenticated;

create function public.admin_update_community_nickname(target_user uuid, new_nickname text) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  nickname_value text := btrim(coalesce(new_nickname, ''));
  saved public.community_profiles%rowtype;
begin
  if target_user is null then
    raise exception 'Community user not found' using errcode = 'P0002';
  end if;
  if nickname_value = ''
     or char_length(nickname_value) > 32
     or nickname_value ~ '[[:cntrl:]]'
     or strpos(nickname_value, chr(8232)) > 0
     or strpos(nickname_value, chr(8233)) > 0 then
    raise exception 'Invalid community nickname' using errcode = '22023';
  end if;

  update public.community_profiles
     set nickname = nickname_value
   where user_id = target_user
   returning * into saved;
  if not found then
    raise exception 'Community user not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'user_id', saved.user_id,
    'username', saved.username,
    'nickname', saved.nickname,
    'avatar_url', saved.avatar_url
  );
end;
$$;

revoke all on function public.admin_update_community_nickname(uuid, text) from public, anon, authenticated;
grant execute on function public.admin_update_community_nickname(uuid, text) to authenticated;

create function public.admin_delete_community_user(target_user uuid) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
begin
  if target_user is null then
    return false;
  end if;
  if target_user = actor then
    raise exception 'Cannot delete current admin account' using errcode = '22023';
  end if;
  if not exists (select 1 from public.community_profiles where user_id = target_user) then
    return false;
  end if;

  delete from auth.users where id = target_user;
  return found;
end;
$$;

revoke all on function public.admin_delete_community_user(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_community_user(uuid) to authenticated;

create function public.admin_add_maintainer(p_username text) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  normalized text := lower(btrim(coalesce(p_username, '')));
  profile public.community_profiles%rowtype;
begin
  if normalized = '' then
    raise exception 'Community user not found' using errcode = 'P0002';
  end if;
  select * into profile from public.community_profiles where username = normalized;
  if not found then
    raise exception 'Community user not found' using errcode = 'P0002';
  end if;

  insert into product_analytics.maintainers (user_id)
  values (profile.user_id)
  on conflict (user_id) do nothing;

  return jsonb_build_object(
    'user_id', profile.user_id,
    'username', profile.username,
    'nickname', profile.nickname,
    'is_admin', true
  );
end;
$$;

revoke all on function public.admin_add_maintainer(text) from public, anon, authenticated;
grant execute on function public.admin_add_maintainer(text) to authenticated;

create function public.admin_remove_maintainer(target_user uuid) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
begin
  if target_user is null then
    return false;
  end if;
  if target_user = actor then
    raise exception 'Cannot remove current admin account' using errcode = '22023';
  end if;

  delete from product_analytics.maintainers where user_id = target_user;
  return found;
end;
$$;

revoke all on function public.admin_remove_maintainer(uuid) from public, anon, authenticated;
grant execute on function public.admin_remove_maintainer(uuid) to authenticated;

-- ============================================================
-- 管理员：社区曲谱
-- ============================================================

create function public.admin_list_community_scores(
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
  from public.community_scores score
  left join public.community_profiles p on p.user_id = score.owner_id
  where term = ''
     or strpos(lower(score.title), term) > 0
     or strpos(lower(score.short_id), term) > 0
     or strpos(lower(coalesce(p.username, '')), term) > 0
     or strpos(lower(coalesce(p.nickname, '')), term) > 0;

  select coalesce(jsonb_agg(item order by updated_at desc, id desc), '[]'::jsonb) into rows
  from (
    select
      jsonb_build_object(
        'id', score.id,
        'short_id', score.short_id,
        'title', score.title,
        'owner_id', score.owner_id,
        'owner_username', p.username,
        'owner_nickname', p.nickname,
        'version', score.version,
        'tags', score.tags,
        'source_hash', score.source_hash,
        'source_length', char_length(score.source),
        'created_at', score.created_at,
        'updated_at', score.updated_at,
        'hidden_at', score.hidden_at,
        'hidden_reason', score.hidden_reason,
        'parent_short_id', score.parent_short_id,
        'parent_version', score.parent_version
      ) as item,
      score.updated_at,
      score.id
    from public.community_scores score
    left join public.community_profiles p on p.user_id = score.owner_id
    where term = ''
       or strpos(lower(score.title), term) > 0
       or strpos(lower(score.short_id), term) > 0
       or strpos(lower(coalesce(p.username, '')), term) > 0
       or strpos(lower(coalesce(p.nickname, '')), term) > 0
    order by score.updated_at desc, score.id desc
    limit lim offset off
  ) page;

  return jsonb_build_object('total', total, 'rows', rows);
end;
$$;

revoke all on function public.admin_list_community_scores(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_list_community_scores(text, integer, integer) to authenticated;

create function public.admin_get_community_score(p_id uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  result jsonb;
begin
  select jsonb_build_object(
    'id', score.id,
    'short_id', score.short_id,
    'title', score.title,
    'source', score.source,
    'owner_id', score.owner_id,
    'owner_username', p.username,
    'owner_nickname', p.nickname,
    'version', score.version,
    'tags', score.tags,
    'source_hash', score.source_hash,
    'created_at', score.created_at,
    'updated_at', score.updated_at,
    'hidden_at', score.hidden_at,
    'hidden_reason', score.hidden_reason,
    'parent_id', score.parent_id,
    'parent_short_id', score.parent_short_id,
    'parent_version', score.parent_version
  ) into result
  from public.community_scores score
  left join public.community_profiles p on p.user_id = score.owner_id
  where score.id = p_id;

  if result is null then
    raise exception 'Community score not found' using errcode = 'P0002';
  end if;
  return result;
end;
$$;

revoke all on function public.admin_get_community_score(uuid) from public, anon, authenticated;
grant execute on function public.admin_get_community_score(uuid) to authenticated;

create function public.admin_set_community_score_hidden(
  p_id uuid,
  p_hidden boolean,
  p_reason text default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  clean_reason text := null;
  updated public.community_scores%rowtype;
begin
  if p_id is null or p_hidden is null then
    raise exception 'Invalid moderation request' using errcode = '22023';
  end if;
  if p_hidden then
    clean_reason := coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'moderated');
    if char_length(clean_reason) > 200 or clean_reason ~ '[[:cntrl:]]' then
      raise exception 'Invalid moderation reason' using errcode = '22023';
    end if;
  end if;

  update public.community_scores
     set hidden_at = case when p_hidden then now() else null end,
         hidden_reason = clean_reason
   where id = p_id
   returning * into updated;
  if not found then
    raise exception 'Community score not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'id', updated.id,
    'short_id', updated.short_id,
    'title', updated.title,
    'hidden_at', updated.hidden_at,
    'hidden_reason', updated.hidden_reason
  );
end;
$$;

revoke all on function public.admin_set_community_score_hidden(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.admin_set_community_score_hidden(uuid, boolean, text) to authenticated;

create function public.admin_delete_community_score(p_id uuid) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
begin
  if p_id is null then
    return false;
  end if;
  delete from public.community_scores where id = p_id;
  return found;
end;
$$;

revoke all on function public.admin_delete_community_score(uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_community_score(uuid) to authenticated;

-- ============================================================
-- 示例曲谱配置
-- ============================================================

create function public.get_public_example_scores() returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'score_id', score_id,
        'name', name,
        'attribution', attribution,
        'source', source,
        'sort_order', sort_order
      ) order by sort_order, score_id
    ),
    '[]'::jsonb
  )
  from public.example_scores
  where enabled;
$$;

revoke all on function public.get_public_example_scores() from public, anon, authenticated;
grant execute on function public.get_public_example_scores() to anon, authenticated;

create function public.admin_list_example_scores() returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  result jsonb;
begin
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'score_id', score_id,
        'name', name,
        'attribution', attribution,
        'source', source,
        'sort_order', sort_order,
        'enabled', enabled,
        'created_at', created_at,
        'updated_at', updated_at
      ) order by sort_order, score_id
    ),
    '[]'::jsonb
  ) into result
  from public.example_scores;
  return result;
end;
$$;

revoke all on function public.admin_list_example_scores() from public, anon, authenticated;
grant execute on function public.admin_list_example_scores() to authenticated;

create function public.admin_create_example_score(
  p_name text,
  p_attribution text,
  p_source text,
  p_sort_order integer default 100,
  p_enabled boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  clean_name text := btrim(coalesce(p_name, ''));
  clean_attribution text := nullif(btrim(coalesce(p_attribution, '')), '');
  clean_source text := coalesce(p_source, '');
  clean_order integer := coalesce(p_sort_order, 100);
  clean_enabled boolean := coalesce(p_enabled, true);
  new_id text;
  created public.example_scores%rowtype;
begin
  if clean_name = ''
     or char_length(clean_name) > 120
     or clean_name ~ '[[:cntrl:]]'
     or strpos(clean_name, chr(8232)) > 0
     or strpos(clean_name, chr(8233)) > 0 then
    raise exception 'Invalid example score name' using errcode = '22023';
  end if;
  if clean_attribution is not null and (
    char_length(clean_attribution) > 200
    or clean_attribution ~ '[[:cntrl:]]'
    or strpos(clean_attribution, chr(8232)) > 0
    or strpos(clean_attribution, chr(8233)) > 0
  ) then
    raise exception 'Invalid example score attribution' using errcode = '22023';
  end if;
  if clean_source = '' or octet_length(clean_source) > 131072 then
    raise exception 'Invalid example score source' using errcode = '22023';
  end if;
  if clean_order < 0 or clean_order > 100000 then
    raise exception 'Invalid example score order' using errcode = '22023';
  end if;

  for attempt in 1..10 loop
    new_id := 'l_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
    begin
      insert into public.example_scores (
        score_id, name, attribution, source, sort_order, enabled, updated_by
      ) values (
        new_id, clean_name, clean_attribution, clean_source, clean_order, clean_enabled, actor
      ) returning * into created;
      exit;
    exception when unique_violation then
      if attempt = 10 then
        raise;
      end if;
    end;
  end loop;

  return jsonb_build_object(
    'score_id', created.score_id,
    'name', created.name,
    'attribution', created.attribution,
    'source', created.source,
    'sort_order', created.sort_order,
    'enabled', created.enabled,
    'created_at', created.created_at,
    'updated_at', created.updated_at
  );
end;
$$;

revoke all on function public.admin_create_example_score(text, text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.admin_create_example_score(text, text, text, integer, boolean) to authenticated;

create function public.admin_update_example_score(
  p_score_id text,
  p_name text,
  p_attribution text,
  p_source text,
  p_sort_order integer default 100,
  p_enabled boolean default true
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
  clean_name text := btrim(coalesce(p_name, ''));
  clean_attribution text := nullif(btrim(coalesce(p_attribution, '')), '');
  clean_source text := coalesce(p_source, '');
  clean_order integer := coalesce(p_sort_order, 100);
  clean_enabled boolean := coalesce(p_enabled, true);
  updated public.example_scores%rowtype;
begin
  if p_score_id is null or p_score_id !~ '^l_[0-9a-z]{12}$' then
    raise exception 'Example score not found' using errcode = 'P0002';
  end if;
  if clean_name = ''
     or char_length(clean_name) > 120
     or clean_name ~ '[[:cntrl:]]'
     or strpos(clean_name, chr(8232)) > 0
     or strpos(clean_name, chr(8233)) > 0 then
    raise exception 'Invalid example score name' using errcode = '22023';
  end if;
  if clean_attribution is not null and (
    char_length(clean_attribution) > 200
    or clean_attribution ~ '[[:cntrl:]]'
    or strpos(clean_attribution, chr(8232)) > 0
    or strpos(clean_attribution, chr(8233)) > 0
  ) then
    raise exception 'Invalid example score attribution' using errcode = '22023';
  end if;
  if clean_source = '' or octet_length(clean_source) > 131072 then
    raise exception 'Invalid example score source' using errcode = '22023';
  end if;
  if clean_order < 0 or clean_order > 100000 then
    raise exception 'Invalid example score order' using errcode = '22023';
  end if;

  update public.example_scores
     set name = clean_name,
         attribution = clean_attribution,
         source = clean_source,
         sort_order = clean_order,
         enabled = clean_enabled,
         updated_at = now(),
         updated_by = actor
   where score_id = p_score_id
   returning * into updated;
  if not found then
    raise exception 'Example score not found' using errcode = 'P0002';
  end if;

  return jsonb_build_object(
    'score_id', updated.score_id,
    'name', updated.name,
    'attribution', updated.attribution,
    'source', updated.source,
    'sort_order', updated.sort_order,
    'enabled', updated.enabled,
    'created_at', updated.created_at,
    'updated_at', updated.updated_at
  );
end;
$$;

revoke all on function public.admin_update_example_score(text, text, text, text, integer, boolean) from public, anon, authenticated;
grant execute on function public.admin_update_example_score(text, text, text, text, integer, boolean) to authenticated;

create function public.admin_delete_example_score(p_score_id text) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := public.admin_require_access();
begin
  if p_score_id is null then
    return false;
  end if;
  delete from public.example_scores where score_id = p_score_id;
  return found;
end;
$$;

revoke all on function public.admin_delete_example_score(text) from public, anon, authenticated;
grant execute on function public.admin_delete_example_score(text) to authenticated;

notify pgrst, 'reload schema';

commit;
