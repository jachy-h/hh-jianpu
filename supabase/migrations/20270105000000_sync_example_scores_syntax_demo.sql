begin;

-- 示例曲谱：把圆滑线、八度、换气、倚音、波音、变拍号 6 首分散语法示例
-- 合并为单声部《常用语法示例》，保留《上下双声部》和经典曲目。

delete from public.example_scores
where score_id in (
  'l_mxpsrp0ttoie',
  'l_mxpsrp0t0swy',
  'l_mxpsrp0tx50l',
  'l_mxpsrp0tqtc4',
  'l_mxpsrp0t352i',
  'l_mxpsrp0tzit2'
);

insert into public.example_scores (score_id, name, attribution, source, sort_order, enabled)
values (
  'l_myd0bo6gbz3n',
  '常用语法示例',
  null,
  $source$---
标题：常用语法示例
调号：C
拍号：4/4
速度：96
来源：哈哈简谱示例
// 合并展示常用简谱写法
---

Q 5,, 6,, 1, 2, | 3, 0 5 6 | 1' 2' 3' 0 | 5' 6' 1'' 2'' |
Q 1/2/ 3/4/ 5/6/ 7/1'/ | 0/5,/ 0/ 6/ 7 1' | 1/. 2// 3 4 5 | #4 5 b7 1' |
Q 5! 5! 5/!5/! 0 | 5 (3/5/) 1' - | 6 (1' 1') 5 | 5 (1/2/) 3 (2/1/) |
Q [5 6 7 1'] | 1 2 v 3 4 | 5 6 v 0/6/ 7 | ^4// 5 - - - |
Q ^6/ 5 - - - | ~5 - - - | ~~5 - - - | ~5, - ~'1 - |
Q tr1 - - - | 5 4 3 2 |
Q ||: 1 2 3 4 | 5 6 7 1' :|| 1' - - - ||
Q @3/4@ 1 3 5 | 5 4 3 | @4/4@ 2 3 4 5 | 1 - - - ||$source$,
  50,
  true
)
on conflict (score_id) do update
set name = excluded.name,
    attribution = excluded.attribution,
    source = excluded.source,
    sort_order = excluded.sort_order,
    enabled = excluded.enabled,
    updated_at = now();

commit;
