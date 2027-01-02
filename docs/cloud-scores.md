# 「我的谱子」云存储

社区账号用户主动开启后，「我的谱子」自动同步到云端，可在其他设备登录同一账号并开启后恢复。运营后台可按用户配置同步上限。

## 范围

- 同步「我的谱子」条目的 `id / title / source / createdAt / updatedAt / community`，保留曲谱 ID 与社区关联。
- 不同步录音、练习会话、练习统计或本地文件夹设置；练习记录继续走个人练习云同步。
- 主站「我的谱子」与 M 站「我的曲谱」提供同一套云同步流程，共用 `services/cloudScoreSyncPresentation.ts` 的状态判定、入口状态、额度、开启预览选择与管理筛选逻辑：
  - 未登录、未开启、首次同步、同步失败、超出额度或名额已满时在列表顶部展示引导 / 异常卡片（M 站仅在「我的曲谱」页签）；开启且同步健康后卡片收起，分别由主站操作栏的云同步入口和 M 站顶栏图标常驻，点击打开管理。
  - 开启前预览展示本机 / 云端数量、额度，以及待上传（随勾选变化）、待下载、待更新、可能冲突四项指标；勾选受可用名额限制，未勾选保留在本机；冲突副本与云端删除后果单独提示。
  - 管理弹窗 / 抽屉包含当前同步状态与「立即同步 / 重试」、额度进度、状态筛选（全部 / 已同步 / 待同步 / 仅本机 / 需处理）与数量、逐曲谱移出云端 / 同步到云端操作；关闭云同步与清空云端都需二次确认。
  - 曲谱列表仅在需要关注时显示同步状态徽标（待同步 / 仅本机 / 超出上限 / 无法同步），健康「已同步」不再逐行标记。

## 云端数据与 RPC

迁移：[`supabase/migrations/20270109000000_community_personal_scores.sql`](../supabase/migrations/20270109000000_community_personal_scores.sql)。

| 表 / 函数 | 说明 |
|---|---|
| `community_personal_scores` | 每用户有效云端曲谱，主键 `(user_id, score_id)`；含 `source_hash` 生成列、`community` JSONB、`revision` |
| `community_personal_score_limits` | 按用户覆盖上限（0–1000）；无记录时使用默认上限 |
| `community_personal_score_tombstones` | 删除 / 移出墓碑，保留 90 天，`kind` 为 `deleted` 或 `released` |
| `community_cloud_score_default_limit()` | 默认上限 `50` |
| `get_community_personal_scores(p_known_hashes)` | 读取额度与快照；已知 `source_hash` 的条目省略 `source` |
| `push_community_personal_scores(p_changes)` | 批量推送；先处理 delete / release，再处理 upsert；按条返回 `applied / unchanged / conflict / quota_exceeded / invalid` |
| `admin_list_community_users` | 增量返回 `cloud_score_count`、`cloud_score_limit`、`cloud_score_limit_custom`，顶层返回 `default_cloud_score_limit` |
| `admin_update_community_cloud_score_limit(target_user, new_limit)` | `new_limit` 为 `null` 恢复默认，否则校验 0–1000 整数 |

- 所有表开启 RLS 且不开放直接访问，只通过 `security definer` RPC 按 `auth.uid()` 读写，并要求存在 `community_profiles`。
- 推送在单事务内锁住当前用户的 `community_profiles` 行，串行化同一账号请求并原子校验配额。
- 已有云端条目更新不受配额限制；新增条目在 `used >= limit` 时拒绝；删除 / 移出立即释放额度。
- 每条记录用 `revision` 做 CAS；内容完全一致返回 `unchanged`，不匹配返回 `conflict` 与当前行 / 墓碑。

## 客户端同步规则

- 本地元数据存于 `localStorage` 键 `hh-jianpu-cloud-scores:<accountId>`：`enabled`、`synced`（fingerprint / sourceHash / revision）、`localOnlyIds`、`lastSyncedAt`、最近限额与用量。默认关闭，按账号 + 本设备生效。
- 开启前通过 `previewCloudScoreEnable` 展示本机 / 云端数量、上传 / 下载 / 更新 / 冲突 / 云端删除统计；超过剩余额度时勾选要上传的曲谱，未勾选加入 `localOnlyIds`。
- 自动同步时机：启动对账与账号恢复后、本机曲谱写入（1.5 秒防抖）、`online`、页面重新可见与手动「立即同步」；跨标签页用浏览器锁串行。账号切换 / 退出立即 abort，迟到响应丢弃。
- 拉取期间本机谱库变化时会丢弃本轮并重新同步；本机谱库损坏时直接暂停并报错，不把空库当作删除上传。
- 本地字段限制与云端一致（ID 字符集、标题 ≤300 字符、谱文 ≤128 KB、社区关联 ≤4 KB、时间戳范围）；超限曲谱标记「无法同步」并保留本机。
- 冲突：较新版本保留原 ID，较旧版本另存本机「（冲突副本）」新 ID 并在额度允许时上传；本地改动遇到远端删除墓碑时同样保留冲突副本。
- 墓碑：普通删除同步删除其他设备本机副本（对方本机已改动则保留冲突副本）；「从云端移出 / 清空云端谱子」写入 `released` 墓碑，其他设备保留本机并转为仅本机。
- 云端行消失且无墓碑（如墓碑过期）时安全默认保留本机并转为仅本机；「放弃存储」只清本机元数据、关闭本设备同步，不请求删除云端。

## 后台配置

管理后台「社区用户」页展示 `已同步 / 上限` 与默认 / 自定义标记，操作列提供「设置云同步上限」弹窗。降低上限不会删除已有云端曲谱，只阻止继续上传；设为 `0` 表示禁止新增云端曲谱。
