# 社区分享的 Supabase 配置

## 应用数据库迁移

1. 新项目先运行[社区曲谱迁移](../supabase/migrations/20261214000000_community_scores.sql)。已经初始化过社区曲谱表的项目跳过这一步。
2. 运行[社区账号迁移](../supabase/migrations/20261214000001_community_accounts.sql)。迁移保留已有曲谱，新增邀请码、昵称和受邀账号发布权限。
3. 运行[默认昵称迁移](../supabase/migrations/20261214000002_community_default_nickname.sql)。注册时不再要求填写昵称；数据库触发器在直接写入未提供昵称时使用用户名作为展示昵称兜底。v0.27.0 起 `community-register` Edge Function 会在注册未提供或空白昵称时自动生成唯一默认昵称并保存，之后可在「社区账号」修改。
4. 运行[邀请码可用性迁移](../supabase/migrations/20261214000003_community_invite_availability.sql)。新增 `community_invite_availability(p_hashes)` RPC，供「我的谱子」小黑猫气泡实时查询候选邀请码是否仍未使用；不返回整张邀请码表。
5. 运行[社区短码迁移](../supabase/migrations/20261216000000_community_short_ids.sql)。为已有社区曲谱回填 `c_...` 短码并更新发布 RPC 与 `community_score_feed` 视图；旧 UUID 链接仍可读取，新分享链接使用短码。
6. 运行[社区 Tag 迁移](../supabase/migrations/20261219000000_community_score_tags.sql)。为社区曲谱新增 `tags` 字段（创建时每条最多 3 个、每个 1～20 字，后由第 22 步迁移放宽到最多 5 个），更新 `community_score_feed` 视图与发布 RPC；旧曲谱默认没有 Tag，无需回填。分享弹窗可在发布、覆盖与另存新谱时填写 Tag，列表与详情展示 `#tag`。
7. 运行[社区评分与源码去重迁移](../supabase/migrations/20261220000000_community_score_ratings.sql)。`community_scores` 增加完整源码的 SHA-256 摘要（旧曲谱按已存 `source` 自动计算，无需回填），`community_score_feed` 末尾追加 `source_hash` 与 `created_at`；新增 `community_score_ratings` 评价表、公开聚合视图 `community_score_rating_summary` 以及 `get_community_score_rating` / `rate_community_score` RPC；重建 `publish_community_score` 保留发送源码原文、分享标题独立保存并在事务内按完整源码去重。该迁移依赖 `extensions` schema 中的 `pgcrypto`（Supabase 项目默认已启用）。其中评价表、聚合视图与评价 RPC 已由第 20 步迁移移除，源码去重与 `source_hash` 保留。
8. 运行[社区账号管理与社区统计迁移](../supabase/migrations/20261219010000_community_account_manage.sql)。新增 `list_my_community_scores()`（只返回当前账号发布的社区曲谱，不含源码）与 `delete_community_score(target_id)`（只允许删除自己的社区曲谱，返回是否删除）；新增 `community_practice_shares` / `community_practice_devices` / `community_practice_daily` 三张表，以及 `get_community_practice_sharing()`、`set_community_practice_sharing(share_enabled, p_device_id, p_last_practiced_at, p_days)`、`sync_community_practice_stats(p_device_id, p_last_practiced_at, p_days)` RPC。每台设备用本地匿名 UUID 上传按本地日期汇总的练习次数/时长，服务端按社区账号求和次数与时长、对练习日期去重计算活跃天数、取最大最近练习时间；同一设备重复同步只替换自己的每日行，不覆盖其他设备。退出社区统计会删除该账号所有设备已统计数据，之后旧设备即使本地缓存过期也无法重新写入；浏览器清除站点数据后视为新设备，旧设备已上传的汇总不会自动删除，可通过退出再参与重置。三张表启用 RLS 且不开放直接读写，仅通过 RPC 访问。
9. 运行[社区统计默认开启与反馈修订迁移](../supabase/migrations/20261220000001_community_feedback_revision.sql)。`community_practice_shares` 增加 `enabled` 字段并为已有社区账号补建默认开启行，新账号创建时自动写入；`get_community_practice_sharing()` 默认返回开启，退出社区统计记录 `enabled=false` 并清理设备/每日数据，之后 `sync_community_practice_stats()` 不会恢复写入；`set_community_practice_sharing(true)` 或首次同步会恢复开启。`list_my_community_scores()` 追加返回 `source_hash` 供评价入口使用，不返回完整源码。
10. 运行[社区账号头像迁移](../supabase/migrations/20261219020000_community_account_avatar.sql)。`community_profiles` 增加可空的 `avatar_key` 字段并约束为内置头像 key（`moon_xiao` / `bamboo` / `note` / `cat` / `cloud` / `harmonica` / `mountain` / `starlight`）；新增 `get_community_account_profile()` 返回账号昵称与头像，新增 `update_community_avatar(new_avatar)` 校验并保存内置头像；旧账号 `avatar_key` 保持 `null`，由前端按账号 ID 稳定生成默认头像。头像只在本人「社区账号」弹窗显示，不公开到社区列表/读谱页；新 RPC 只授权 `authenticated`，表不开放直接读写。
11. 运行[社区账号随机头像 URL 迁移](../supabase/migrations/20261219030000_community_account_avatar_url.sql)。`community_profiles` 增加可空 `avatar_url`，仅允许 `https://images.xxapi.cn/images/head/` 下安全图片文件名（`.jpg/.jpeg/.png/.webp`，长度不超过 300）；重建 `get_community_account_profile()` 返回 `{nickname, avatar_key, avatar_url}`；`update_community_avatar` 保存内置头像时清空 `avatar_url`；新增 `update_community_avatar_url(new_avatar_url)` 校验并保存随机头像 URL、同时清空 `avatar_key`；新函数只授权 `authenticated`。随机头像通过浏览器直接调用 `GET https://v2.xxapi.cn/api/head` 获取图片地址（免密钥、CORS 允许、不发送账号/昵称/曲谱信息），接口或图片加载失败时保留原头像或回退内置默认头像。
12. 运行[移除内置头像迁移](../supabase/migrations/20261219040000_community_account_avatar_random_only.sql)。删除 `update_community_avatar(text)` 函数、`community_profiles.avatar_key` 字段及其约束；重建 `get_community_account_profile()` 只返回 `{nickname, avatar_url}`；重建 `update_community_avatar_url(new_avatar_url)` 只保存 xxapi 随机头像地址。前端只保留随机头像入口，未设置头像的账号在读取资料或登录后会自动调用随机头像接口获取并保存一个默认随机头像，接口或保存失败时继续显示通用默认占位头像，不再提供内置头像选择。
13. 运行[社区曲谱评价清理迁移](../supabase/migrations/20261221000000_community_score_rating_cleanup.sql)。更新 `delete_community_score(target_id)`：删除社区曲谱时，如果已经没有任何社区曲谱使用同一完整源码摘要，同时清理 `community_score_ratings` 中对应的评价；仍有其他同源码社区曲谱时保留共享评价，避免留下孤立聚合结果。（该评价清理逻辑已由第 20 步迁移随评价表一并移除。）
14. 运行[匿名社区与同曲接力迁移](../supabase/migrations/20261222000000_community_relay.sql)。公开 `community_score_feed` 不再返回昵称（`nickname` 固定为空）、时间降为北京时间日期，并在列表、直链和直读中隐藏被管理员隐藏的曲谱；新增 `community_relays`（同曲练法，最多保留 30 天、每身份每谱每个北京时间自然日最多一棒、可含同段上游引用）、`community_practice_praises`（每身份每棒一份掌声）、`community_receipts_seen`、`community_reports`（固定原因且按举报人+目标去重）、`community_write_limits`。新增 RPC：`list_community_practice_relays`（公开练法，不含账号与精确时间）、`list_my_community_relays`、`get_community_praised_relay_ids`、`publish_community_relay`、`withdraw_community_relay`、`praise_community_relay`、`unpraise_community_relay`、`get_community_receipts`、`mark_community_receipts_seen`、`report_community_content`；管理员函数 `admin_moderate_community_content` 与 `purge_expired_community_relays` 仅授权 `service_role`。同迁移新增独立浏览器统计 `site_usage_browsers`、`record_site_usage(uuid, 'visit'|'use')`（只保存随机浏览器标识摘要、首次访问日期与可空的首次使用日期，按北京时间记账）与仅供 `service_role` 读取的 `site_usage_summary`；新增按日试运行事件 `community_trial_events`、`record_community_trial_event(text)` 与仅供 `service_role` 的 `community_trial_summary`。所有底表启用 RLS 且不开放客户端直接读写。（其中练法相关表/RPC、举报与试运行事件已由第 21 步迁移移除，仅保留独立站点使用统计 `site_usage_*` 与隐藏曲谱字段。）
15. 在社区专用项目仍可登录现有用户的前提下，在 Authentication 关闭公开注册「Allow new users to sign up」，保留 Email provider 以使用 Supabase Auth 的密码登录。社区账号通过服务端注册，用户无需提供真实邮箱，也无需配置验证码模板。建议在测试环境确认公开注册仍关闭。v0.27.0 起同曲练法已移除，不再需要开启 Anonymous sign-ins（匿名登录）；历史迁移中的匿名练法入口已停用，如已开启可关闭并可清理过期匿名账号。[Supabase Auth 开关说明](https://supabase.com/docs/guides/auth/general-configuration)
16. 运行[社区练习记录迁移](../supabase/migrations/20261223000000_community_practice_calendar.sql)。应用前确认第 9 步的 `20261220000001_community_feedback_revision.sql` 已在目标库生效（`community_practice_shares.enabled` 存在）；缺失时先应用该迁移，不要假定线上已开启统计。本迁移新增只读、无参的 `get_community_practice_calendar()`：仅联结已开启社区统计的账号，按本地练习日期汇总最近 53 周（并为 UTC 前后本地日期各预留一天）的日期，只返回 `practice_date, participant_count, practice_count, duration_seconds`；仅授权 `anon` 和 `authenticated` 执行，三张统计底表仍不开放直接读写。前端只读取公开汇总，不包含账号、设备、曲名、曲谱或录音信息。
17. 运行[社区练习记录门槛迁移](../supabase/migrations/20261224000000_community_practice_calendar_min_one.sql)。将 `get_community_practice_calendar()` 替换为当天至少有 1 个参与账号练习即展示汇总；权限、53 周窗口与返回字段不变。前端同步把色阶调整为 1–5、6–10、11–20、21 人及以上。
18. 运行[公开曲谱恢复昵称迁移](../supabase/migrations/20261224000001_community_score_feed_nickname.sql)。重建 `community_score_feed` 联结 `community_profiles` 返回分享人昵称，同时保留隐藏曲谱过滤与北京时间日期格式；社区曲谱卡片显示分享人昵称，缺失时回退「匿名分享」。
19. 运行[社区练习记录头像迁移](../supabase/migrations/20261225000000_community_practice_calendar_avatars.sql)。重建 `get_community_practice_calendar()`，在原有汇总字段后追加 `participant_avatars text[]`：按当天练习遍数降序返回最多 5 个参与者头像 URL（仅取启用社区统计且当天练习过的账号；未设置头像的位置为 `null`，由前端显示占位头像），不返回账号 ID、昵称、设备或曲谱信息。权限、53 周窗口与至少 1 人门槛保持不变；前端在摘要「n 人」后展示最多 5 个重叠头像，超过 5 人显示 `+N` 省略徽标，并兼容尚未应用本迁移（缺少该列）的旧响应。
20. 运行[移除社区曲谱评价迁移](../supabase/migrations/20261227000000_remove_community_score_ratings.sql)。删除评价表 `community_score_ratings`、聚合视图 `community_score_rating_summary`、`get_community_score_rating` / `rate_community_score` RPC 与辅助函数，并重建不含评价清理的 `delete_community_score`；保留 `source_hash` 去重、发布、标签、头像与练习统计。该迁移会删除已有评价数据；前端同步移除评价入口、弹窗、难度星/雷达图与「常用乐器」切换。
21. 运行[移除同曲练法迁移](../supabase/migrations/20261226000000_remove_community_relay.sql)。删除练法、掌声、回执已读、举报、写入限流与试运行事件相关表、RPC 与视图，并重建 `admin_moderate_community_content` 仅支持 `'score'`；保留 `community_scores.hidden_at/hidden_reason`、公开曲谱视图与独立站点使用统计 `site_usage_*`。该迁移会永久删除已有练法相关数据且不可恢复；执行后可在测试数据库运行 [练法移除校验](../supabase/tests/community_relay_removed.sql)（测试数据回滚）。

22. 运行[社区 Tag 上限迁移](../supabase/migrations/20261228000000_community_score_tags_limit_five.sql)。将 `valid_community_tags(tags)` 与 `publish_community_score(...)` 的数量上限从 3 个放宽到 5 个，保留每个 1～20 字、去重、非空与控制字符校验；`community_scores_tags_valid` 约束保持不变并自动使用新的校验函数，已有最多 3 个 Tag 的曲谱无需回填。前端同步支持最多 5 个标签胶囊、回车／空格／逗号添加与常见乐器／风格推荐标签。

23. 运行[社区标签搜索迁移](../supabase/migrations/20261229000000_community_tag_search.sql)。新增只读 `search_community_tags(search_query text default '', max_results integer default 8)`：从可见社区曲谱的 Tag 中按子串不区分大小写匹配，按使用次数降序返回最多 20 个标签文本，过滤隐藏曲谱、不返回曲谱或账号信息；撤销公共执行后授予 `anon` 与 `authenticated`。前端在分享弹窗标签输入变化后防抖调用并展示「已有标签」候选，点击即可添加。

24. 运行[我分享曲谱标签更新迁移](../supabase/migrations/20261230000000_community_score_tag_update.sql)。新增 `update_my_community_score_tags(target_id uuid, new_tags text[])`：仅允许登录社区账号更新自己发布的社区曲谱标签，复用最多 5 个、每个 1～20 字、去重、非空与无控制字符校验，只写 `tags`，不修改源码、版本号与更新时间；曲谱不存在或不属于本人时返回 `null`，仅授予 `authenticated`。前端在「我分享的曲谱」每项显示「添加标签／编辑标签」，展开统一标签编辑器（含已有标签搜索与推荐标签），保存后即时更新该行标签与社区列表。
25. 运行[社区练习记录昵称迁移](../supabase/migrations/20261231000000_community_practice_calendar_nicknames.sql)。重建 `get_community_practice_calendar()`，在原有汇总字段后追加 `participant_nicknames text[]`：与 `participant_avatars` 等长同序，返回当天练习遍数前 5 位参与者的昵称（仅取启用社区统计且当天练习过的账号；账号资料缺失时为 `null`），仍不返回账号 ID、设备、曲名或曲谱信息。权限、53 周窗口与至少 1 人门槛保持不变；前端在每个参与者头像上悬停、聚焦或点按显示包含较大头像与昵称的气泡，昵称缺失时回退「社区乐友」，并兼容尚未应用本迁移（缺少该列）的旧响应。
26. 运行[社区曲谱练习摘要迁移](../supabase/migrations/20270101010000_community_score_practice.sql)。新增 `community_practice_scores` 表（按账号、设备、社区曲谱保存最近练习时间，外键级联到练习设备与社区曲谱）并启用 RLS、不开放直接读写；新增 `sync_community_practice_scores(p_device_id, p_scores)`（仅 `authenticated`，需社区账号且沿用「参与社区统计」开关，关闭时拒绝写入，整批替换本设备按曲谱记录，跳过隐藏/已删除曲谱并校验范围与重复）与公开只读 `get_community_score_practice_summaries(p_score_ids)`（`anon` / `authenticated`，单次最多 60 首可见曲谱，返回 `score_id, participant_count, participant_avatars text[], participant_nicknames text[], last_practiced_at`，最多 3 个头像/昵称同序，不返回账号 ID 或设备 ID）。前端在社区曲谱页播放时把曲谱 UUID 写入本地练习会话，仅参与社区统计的账号随每日汇总一起同步；社区曲谱卡片右上角常驻显示最多 3 个练习者头像与 `+N` 徽标，悬停/聚焦/点按头像栈显示小票样式说明（名单人数与北京时间最近一次练习）。关闭社区统计会随设备级联删除按曲谱记录，历史练习因缺少曲谱维度不回填。
26. 运行[社区昵称校验迁移](../supabase/migrations/20270101000000_community_nickname_validation.sql)。收紧 `community_profiles` 昵称约束为去除首尾空白后 1–32 个字符、无控制字符、换行或 `U+2028` / `U+2029`；新增唯一索引 `community_profiles_nickname_unique`（按 `lower(btrim(nickname))`，忽略大小写与首尾空白防止重复）；重建 `update_community_nickname(new_nickname text)`，保存前 trim 并校验非空、长度与非法字符（抛出 `22023`），重复昵称由唯一索引抛出 `23505`，未登录或无社区账号资料仍抛出 `42501`。前端在保存前先行校验，分别提示空、超长、非法字符、重复与保存失败。
27. 运行[社区曲谱不可变迁移](../supabase/migrations/20270101020000_community_score_immutable.sql)。重建 `publish_community_score(...)`：保留原参数签名用于兼容旧客户端，但带 `expected_id` / `expected_version` 的覆盖请求一律抛出 `22023`，已发布曲谱不再允许更新源码、标题或版本；发布只按完整源码 SHA-256 摘要与原文去重，重复时返回已有条目，否则插入新曲谱（版本 1），同一 `request_id` 重试保持幂等。移除 `community_scores.title_key` 及其全局唯一约束，源码不同的本地修改版可使用相同标题发布为新曲谱；已有社区曲谱与历史数据不改写。`update_my_community_score_tags` 保持不变，仍只允许发布者更新 Tag，不修改源码、标题、版本号或更新时间。应用后运行 [社区曲谱发布与去重测试](../supabase/tests/community_scores.sql) 与 [账号测试](../supabase/tests/community_accounts.sql)（事务回滚）。

28. 在测试环境应用社区练习会话迁移并运行回归。新版客户端按会话 ID 合并记录，替换已升级设备的旧汇总，其他设备的旧汇总保留。新版 Web 需要先部署该迁移。关闭统计清除会话的公开统计字段与汇总，保留归属用于账号隔离。旧日报缺少会话 ID，跨设备旧历史的重复计数无法逐笔分辨。 [迁移](../supabase/migrations/20270101030000_community_practice_events.sql) · [回归 SQL](../supabase/tests/community_practice_events.sql)
29. 运行[公开只读站点统计迁移](../supabase/migrations/20270101040000_public_site_usage_history.sql)。新增 `get_public_site_usage_history()`：按北京时间返回从统计起点（无记录时允许为空）到今天的每日累计快照 `as_of_date, enabled_date, visited_browsers, used_browsers, used_today`，仅返回每日聚合计数，不返回浏览器哈希、行级日期、账号或设备信息。函数使用 `security definer` 与固定 `search_path`，撤销默认执行权限后仅授权 `anon` / `authenticated`；`site_usage_browsers` 与仅 `service_role` 可读的 `site_usage_summary` 仍不开放给客户端。看板通过该 RPC 与现有 `get_community_practice_calendar()` 直接读取公开统计，不提供文件导入。可在测试数据库运行 [公开站点统计测试](../supabase/tests/public_site_usage_history.sql)（事务包裹并回滚）。该统计为公开聚合信息。

30. 运行[个人练习记录迁移](../supabase/migrations/20270101050000_community_personal_practice.sql)。新增 `community_personal_practice_accounts`、`community_personal_practice_events` 与 `community_personal_practice_legacy_days` 三张私有表（启用 RLS、撤销客户端直接表访问、账号删除级联清理），以及仅授权 `authenticated` 的 `sync_community_personal_practice(p_account_id, p_events, p_legacy_days)` 和 `get_community_personal_practice(p_account_id, p_after_revision, p_limit)` RPC。个人表不保存曲名、曲谱 ID、源码、歌词、评分、录音或设备路径；会话 ID 的归属仍登记在 `community_practice_events(id, user_id)`，公开与个人两条路径共用归属裁决；同一 ID 重复写入只计一遍、首次日期固定、时长取较大值，旧版每日次数按账号和日期取最大值；账号内递增修订号支持分页读取新增与更新，首次个人同步会把本人仍有有效日期的公开社区事件补入个人表。关闭社区统计只清理公开字段，不影响私有表。应用后可在测试数据库运行 [个人练习记录测试](../supabase/tests/community_personal_practice.sql)（事务包裹并回滚）。

31. 运行[社区曲谱更新与来源迁移](../supabase/migrations/20270102000000_community_score_updates.sql)。`community_scores` 追加可空 `parent_id`（父曲谱删除时置空）、`parent_short_id`（来源短码快照）与 `parent_version`；新增 `update_my_community_score(target_id, expected_version, score_title, score_source, submission_id, score_tags)` 供发布者按同一社区 ID 更新标题、源码、标签，版本递增并保留 `id / short_id / created_at / parent_*`，版本不匹配返回 `conflict` 与当前版本，非本人或已隐藏返回 `missing`，同一 `submission_id` 重试保持幂等。重建 `publish_community_score(...)`：保留旧参数，带 `expected_id` / `expected_version` 的覆盖请求仍被拒绝；新增 `parent_id` / `parent_version` 参数（必须成对提供且父曲谱可见、版本合法），返回 `owned` 标记重复曲谱是否属于当前账号。重建 `community_score_feed` 追加 `parent_id / parent_short_id / parent_version / parent_title`（父级隐藏时不返回标题），重建 `list_my_community_scores()` 返回 `source_hash` 与来源字段。迁移只增加可空列、索引、函数与视图，不改写历史数据；新 Web 使用抽取父级字段的查询，需先应用本迁移再部署 Web。应用后可在测试数据库运行 [社区曲谱更新与来源测试](../supabase/tests/community_score_updates.sql)、[发布测试](../supabase/tests/community_scores.sql) 与 [账号测试](../supabase/tests/community_accounts.sql)（均事务回滚）。

32. 运行[统计地理归属地迁移](../supabase/migrations/20270108000000_analytics_geo.sql)。`site_usage_events` 与 `product_analytics.events` 增加可空 `country_code / region / city` 列与格式约束，仅 `visit` 事件允许携带；重建 `record_site_usage_events`、`get_public_site_usage_insights`、`record_product_analytics` 与 `product_analytics.ops_insights`，站点与产品公开聚合新增国家/地区、省/州、城市分组（旧记录归 `unknown`），并重建近 90 天产品结算快照。只保存 IP 归属地派生字段，不保存原始 IP。应用后可在测试数据库运行 [地理归属地测试](../supabase/tests/analytics_geo.sql)（事务回滚）。

## 部署注册函数

在 Supabase Dashboard 的 Edge Functions 创建 `community-register`，部署 [index.ts](../supabase/functions/community-register/index.ts)。在该函数的详情中关闭网关 JWT 检查，以允许未登录用户提交邀请码。注册函数会验证邀请码，数据库在创建账号时核销邀请码。函数使用 Supabase 自带的 `SUPABASE_URL` 和服务端密钥，不需要向前端提供管理凭据。v0.27.0 起，注册未提供或传入空白昵称时，函数自动生成唯一的 `社区乐友 + 时间戳(36进制) + 随机数(36进制，去掉 0. 前缀)` 作为展示昵称并写入账号资料，创建前查重并由数据库唯一索引兜底；更新该函数后需要重新部署。[Dashboard 部署方法](https://supabase.com/docs/guides/functions/quickstart-dashboard) · [函数 JWT 设置](https://supabase.com/kb/troubleshooting/edge-function-401-error-response)

## 部署地理归属地函数

`analytics-geo` 通过请求头识别访问者 IP，由服务端查询 `ipwho.is` 并只返回清洗后的国家/地区、省/州和城市字段；不接收请求体中的 IP，不保存原始 IP，上游失败时降级为请求头中的国家码或空对象。`supabase/config.toml` 已设置 `verify_jwt = false`，匿名统计请求无需登录。

```bash
supabase functions deploy analytics-geo --project-ref aplmbczsugxfgjtczltv
node --test supabase/functions/analytics-geo/geo.test.ts
```

如果已在本地登录 Supabase CLI，可从仓库根目录部署注册函数。

```bash
supabase functions deploy community-register --project-ref <项目引用>
```

## 生成邀请码

在 Supabase SQL Editor 运行下列 SQL 生成 5 个新邀请码。每个邀请码为 6 位小写字母或数字，使用去掉易混淆字符的 Crockford Base32 字母表（不含 `i`、`l`、`o`、`u`），输入时不区分大小写。把返回结果按人分发，每个邀请码成功注册后自动失效。数据库只保存哈希。重新运行下列 SQL 会再生成 5 个码。

```sql
with new_codes as materialized (
  select string_agg(
    substr(
      '0123456789abcdefghjkmnpqrstvwxyz',
      (get_byte(decode(replace(gen_random_uuid()::text, '-', ''), 'hex'), 0) % 32) + 1,
      1
    ),
    '' order by i
  ) as code
  from generate_series(1, 5) as code_no(n)
  cross join generate_series(1, 6) as pos(i)
  group by n
), saved as (
  insert into public.community_invites (code_hash)
  select encode(sha256(convert_to(code, 'UTF8')), 'hex')
  from new_codes
  returning code_hash
)
select code
from new_codes
join saved on saved.code_hash = encode(sha256(convert_to(new_codes.code, 'UTF8')), 'hex');
```

旧版 32 位邀请码不再被注册接口接受；升级前已生成但未使用的旧码需要重新生成。

如需撤销尚未使用的邀请码，可以按同样的哈希定位对应行并设置 `revoked_at`。

「我的谱子」小黑猫气泡使用 `community_invite_availability(p_hashes)` 实时查询候选邀请码的可用状态：每次最多 20 个哈希，只返回传入哈希对应的 `available` 布尔值，不返回明文或整张表。该接口允许调用方探测任意哈希且没有内置限流，新增邀请码时仍需同步更新 Web 的 `PAGE_PET_INVITE_CODES` 并重新发布。

## 配置 Web

- 在项目 Connect 面板复制 Project URL 和 Publishable Key。旧项目也可以用 `anon` key。[Supabase API 密钥文档](https://supabase.com/docs/guides/api/api-keys)
- 本地复制 [环境变量样例](../apps/web/.env.example) 到 `apps/web/.env.local` 并填入两项，然后重启开发服务器。
- GitHub Pages 构建读取仓库 Actions Variables 中的 `VITE_SUPABASE_URL` 和 `VITE_SUPABASE_PUBLISHABLE_KEY`。Vite 会把这些值写入浏览器构建，只能使用公开密钥。
- 同曲练法功能及 `VITE_COMMUNITY_RELAY_READ / WRITE` 配置已移除。
- 站长只读汇总（在 Supabase SQL Editor 以服务端身份执行）：
  - `select * from public.site_usage_summary;`：按北京时间查看启用日期、累计访问人数、累计使用人数与今日新增使用人数（首页 GoatCounter「累计浏览」仍单独统计浏览量；停用统计可清空 `site_usage_browsers`，重启后启用日期重新开始）。
  - `select public.admin_moderate_community_content('score', '<目标 UUID>', true | false, '原因');`：管理员隐藏/恢复曲谱。

## 联调

在测试项目用两个不同的邀请码注册账号，注册表单只填写用户名、密码和邀请码，确认新账号的展示昵称自动生成为以「社区乐友」开头、包含时间戳与随机数 36 进制片段的唯一昵称（非空、不超过 32 个字符、不等于用户名）。确认重复使用旧码无法注册，换一个浏览器用同一用户名密码可以登录并查看自己发布的社区曲谱；不同源码使用相同分享名会各自发布为新曲谱，覆盖请求会被拒绝。更新昵称后在未登录窗口确认社区列表和读谱页显示新昵称。发布一首带 Tag 的曲谱，确认社区列表与读谱页显示 `#tag`、最多 5 个且单个不超过 20 字，超过 5 个或超过 20 字会被拒绝；输入标签片段时确认下方实时出现匹配的已有标签，点击即可添加，已添加或隐藏曲谱的标签不会出现。

评分与去重联调：发布曲谱后再次用不同分享名发布完全相同的源码，确认提示「社区已有相同曲谱」并链接到已有条目；只改空格、换行或内嵌标题后可正常发布；已发布曲谱不可修改，本地修改源码后重新分享（标题可相同）会得到新的曲谱 ID、版本 1 与新摘要，旧曲谱源码保持不变，原源码再次发布仍指向最早条目；携带覆盖目标的旧式请求会被拒绝。社区读谱页顶栏显示分享标题而谱面仍按原文渲染；从社区分享进入与本地完整源码一致的曲谱时直接打开对应「我的谱子」本地曲谱，从「我的谱子」打开与社区曲谱完整源码一致的谱并播放时，练习记录同样计入该社区曲谱的练习摘要。确认「我的谱子」与社区列表不再出现「评价」按钮、难度星/雷达图或评价弹窗，「我的练习」不再显示「常用乐器」切换；在测试数据库运行 [评价移除测试](../supabase/tests/community_rating_removal.sql) 确认评价对象已移除。社区账号管理与练习分享联调：登录社区账号后点击「社区账号 · 昵称」，确认弹窗显示当前昵称、自己发布的社区曲谱列表；删除其中一首，确认社区列表与总数同步移除，而本机「我的谱子」和练习记录不变。用另一个账号确认看不到、也删不掉该曲谱。打开「参与社区统计」确认默认已勾选；直接练习或在 Supabase 表编辑器/查询确认当前设备写入每日汇总，另一台浏览器登录同一账号并打开弹窗后勾选状态仍为开启、账号汇总合并两台设备的次数与时长且活跃日期去重；同一设备重复同步不增加次数；取消勾选后该账号所有设备的已统计每日记录均被删除，继续练习也不会重新写入。可在测试数据库运行 [发布与评分测试](../supabase/tests/community_scores.sql)、[账号测试](../supabase/tests/community_accounts.sql) 与 [账号管理与练习分享测试](../supabase/tests/community_account_manage.sql)，测试数据在脚本结束后回滚。社区账号身份卡联调：登录社区账号后点击「社区账号 · 昵称」，确认弹窗顶部显示身份卡（随机头像或默认占位图、昵称、「社区账号」标识）与「换一个随机头像」按钮，不再出现内置头像选择；点击「换一个随机头像」后确认浏览器请求 `https://v2.xxapi.cn/api/head`，成功加载并保存 `https://images.xxapi.cn/images/head/...` 图片后头像更新并提示成功，刷新页面或换设备登录仍保留；未设置头像的账号会自动获取并保存一个默认随机头像，获取失败时保持通用默认占位头像且不阻塞登录；断网或接口异常时保持原头像并提示，图片加载失败回退默认占位头像，且不影响昵称、曲谱列表与社区统计；关闭弹窗后未登录状态不显示身份卡。PC 宽度（`md` 及以上）确认弹窗为双栏，左侧身份卡/昵称/参与社区统计，右侧为「我分享的曲谱」，移动端仍为单列（身份卡 → 昵称 → 我分享的曲谱 → 参与社区统计）。可在测试数据库运行 [头像测试](../supabase/tests/community_account_avatar.sql)，测试数据在脚本结束后回滚。

社区练习记录联调：先确认目标库已应用 `20261220000001_community_feedback_revision.sql`、`20261223000000_community_practice_calendar.sql`、`20261224000000_community_practice_calendar_min_one.sql`、`20261224000001_community_score_feed_nickname.sql`、`20261225000000_community_practice_calendar_avatars.sql` 与 `20261231000000_community_practice_calendar_nicknames.sql`。在测试项目准备社区账号保持「参与社区统计」开启，在「社区分享」分类底部确认出现蓝色「社区练习记录」卡片，游客与已登录账号看到相同公开汇总；只要有 1 个账号练习的日期就显示去重人数、遍数与时长，「n 人」后展示当天最多 5 个参与者头像（未设置头像显示通用占位头像），超过 5 人显示 `+N` 省略徽标，旧记录缺少时长时显示「时长未记录」；将鼠标悬停在头像上（或键盘聚焦、触屏点按）确认气泡展示该参与者更大的头像与昵称，昵称缺失显示「社区乐友」，`+N` 徽标不显示参与者资料，移出、点击外部或按 Escape 后气泡关闭；同一账号多设备练习按一人统计，同一设备重复同步不累加；关闭某个账号的「参与社区统计」后该账号数据、头像与昵称被删除，其他账号的汇总仍保留，全部账号关闭后对应日期隐藏。确认可切换日期、用方向键/Home/End 浏览、回到今天、查看「统计说明」，以及「我的谱子」等其他分类和搜索时仍显示本机热力图与下载入口；切换社区账号或关闭账号弹窗后社区卡片刷新。可在测试数据库运行 [社区练习记录测试](../supabase/tests/community_practice_calendar.sql)，测试数据在脚本结束后回滚。

社区曲谱卡片练习者联调：确认目标库已应用 `20261220000001_community_feedback_revision.sql` 与 `20270101010000_community_score_practice.sql`。用两个开启「参与社区统计」的社区账号分别从 `/score/community/<短码>` 打开同一首社区曲谱并播放，确认本地练习会话带该曲谱 UUID 且同步后卡片右上角常驻显示重叠头像（最多 3 个，其余以 `+N` 徽标表示），悬停/聚焦/点按头像栈显示小票说明「昵称、昵称 等 N 人练习过，最近一次 YYYY-MM-DD HH:mm 练习」（北京时间为准，昵称缺失显示「社区乐友」）；同一账号多设备只计 1 人且最近时间取最大值，与社区曲谱完整源码一致的「我的谱子」本地曲谱练习也计入（打开时按源码哈希匹配并回填缺失的社区来源），源码不一致或曲库曲谱不计入，隐藏或删除的曲谱不再展示；关闭某账号「参与社区统计」后其头像/昵称/人数与时间随之移除；游客也能看到摘要但不能直接读取 `community_practice_scores` 底表。可在测试数据库运行 [社区曲谱练习摘要测试](../supabase/tests/community_score_practice.sql)，测试数据在脚本结束后回滚。

社区昵称校验联调：确认目标库已应用 `20270101000000_community_nickname_validation.sql`。登录社区账号点击「社区账号 · 昵称」→「编辑」修改昵称：保存空或纯空白昵称提示「昵称不能为空。」，输入超过 32 个字符提示「昵称最多 32 个字符。」，输入换行、控制字符或 `U+2028` / `U+2029` 提示「昵称不能包含换行或控制字符。」，与另一账号昵称相同或仅大小写不同提示「该昵称已被使用，请换一个。」；合法昵称首尾空白自动去除并保存成功，提示「昵称已更新。」，本人仅修改昵称大小写也可保存；网络或其他异常提示「昵称保存失败，请重试。」并保留输入内容。可在测试数据库运行 [昵称校验测试](../supabase/tests/community_nickname_validation.sql)，测试数据在脚本结束后回滚。

个人练习记录联调：确认目标库已应用 `20270101050000_community_personal_practice.sql`。用两个账号登录并从社区账号弹窗确认「个人练习记录」区域显示最近同步时间、待上传数量与范围说明；游客先练两遍再登录，首次弹出合并历史确认，展示目标昵称、日期范围、天数、遍数、旧版同日可能少算的限制及当前社区统计状态，可先关闭社区统计再确认；选择「暂不合并」后个人面板和社区统计都不含这批未归属记录，账号弹窗仍可再次进入合并；确认只合并预览过的那批，确认期间新产生的记录不会一并上传。两台浏览器登录同一账号分别练习，等待同步后两端热力图、连续天数、成长提示与 JSON 下载的 `days` 一致；复制同一条会话到另一设备不会增加遍数，暂停后补写时长只更新时长。在「参与社区统计」关闭时继续练习，个人历史仍可跨端恢复且公开社区日历、曲谱卡片与看板没有该账号贡献；退出或切换另一个账号后，个人面板、下载和网络请求都不包含前一个账号的云端记录，再切回原账号可续传离线期间的待传记录。可在测试数据库运行 [个人练习记录测试](../supabase/tests/community_personal_practice.sql)，测试数据在脚本结束后回滚。

练法移除联调：确认目标库已应用 `20261226000000_remove_community_relay.sql`。社区列表只保留「最新曲谱」（显示分享人昵称与北京时间日期，昵称缺失回退「匿名分享」），不出现「大家在练」「社区回应」、举报入口或练法未读角标；读谱页没有底部跟练面板与播放完成后的「接一棒 / 分享练法」；社区账号弹窗未登录仅显示登录/注册，不再出现匿名乐友身份或「我的练法」，社区账号入口未登录显示「社区账号」；首页没有次日练习提醒。旧邀请链接（带 `version/from/to/speed` 参数）仍可打开公开曲谱全谱且不套用循环段与倍速。社区曲谱与账号、练习统计、社区练习记录与独立匿名使用统计仍正常。可在测试数据库运行 [练法移除校验](../supabase/tests/community_relay_removed.sql)，测试数据在脚本结束后回滚。


32. 运行[运营后台迁移](../supabase/migrations/20270104000000_ops_admin_backend.sql)，再运行[示例曲谱合并迁移](../supabase/migrations/20270105000000_sync_example_scores_syntax_demo.sql)。`public.example_scores` 表初始化内置示例后同步为 1 首单声部《常用语法示例》、1 首《上下双声部》示例与经典曲目，共 12 首（`anon` / `authenticated` 仅通过 `get_public_example_scores()` 公开只读）；新增后台管理 RPC（`admin_*`）校验 `auth.uid()` 同时属于 `product_analytics.maintainers` 与 `community_profiles`，支持社区用户查看/改昵称/删除、管理员白名单增删、社区曲谱查看/隐藏/恢复/删除、示例曲谱 CRUD；首个管理员按社区用户名 `jachy` 写入白名单。配套后台项目为 `../hh-jinapu-backend`。应用后可运行 [后台回归测试](../supabase/tests/admin_backend.sql)（事务回滚）。Web 主站与 M 站启动时通过 `get_public_example_scores()` 动态替换「示例曲谱」分类，失败/为空时回退内置示例；内置 JSONC 与线上配置需要同步维护。

社区曲谱更新与来源联调：确认目标库已应用 `20270102000000_community_score_updates.sql`。发布者发布一首曲谱后进入「我的谱子」确认显示「已发布到社区 · 第 1 版」；修改本地谱文后确认显示「本地有修改，可更新到社区」，打开「分享/打印 → 分享到社区」确认出现「更新社区版本」说明，更新后仍指向同一社区短码、版本变为第 2 版，练习记录与历史链接不变；另一设备同样修改并更新后，旧设备再次打开分享窗口应提示「社区已有新版本」，可选择改用社区最新版或再次确认以本地内容更新。用另一个账号/未登录窗口打开社区曲谱，确认自动在「我的谱子」生成带本地 ID 的只读副本并在编辑器顶部显示「来自社区 @短码 · 第 N 版」；发布者更新后重新打开该副本，确认自动同步最新标题与谱文，同时保留本地练习与录音；该副本在确认修改前无法改源码或识谱导入，点击「继续修改」确认后状态变为「我的修改版」，之后社区再次更新不再覆盖它；在「分享/打印」重新发布会得到新的社区短码并在社区列表、读谱页与「我分享的曲谱」显示来源曲谱与版本，原社区曲谱保持不变。删除原社区曲谱后，本地副本仍保留并提示可转为本地曲谱。可在测试数据库运行 [社区曲谱更新与来源测试](../supabase/tests/community_score_updates.sql)，测试数据在脚本结束后回滚。
