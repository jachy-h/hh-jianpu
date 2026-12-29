---
name: pr-review
description: 检查 GitHub PR 给合并建议：定时任务触发或用户说「检查 PR / 查 PR / 看看 PR / 合并 #N」时使用；PR 冲突（mergeable=false / CONFLICTING / DIRTY）走 conflict-rebase.md 本地 rebase 解冲突并安全强推。默认仓库 jachy-h/hh-jianpu，合并必须等用户确认，用 rebase 合并后删除源分支。
compatibility: copilot,opencode,qwen,claude
metadata:
  audience: all-agents
  trigger: "检查 PR / 查 PR / 合并 #N / PR 冲突 / rebase / 强推"
---

# PR 检查与合并（pr-review）

## 触发场景

- 定时任务发来的消息（含「[定时任务]」字样或「检查 hh-jianpu 的 open PR」）
- 用户说「检查 PR」「查一下 PR」「看看 hh-jianpu 的 PR」「合并 #9」「合 #9」「合并 9」
- 用户指定其他仓库时以用户为准

## 默认设定

- 仓库：jachy-h/hh-jianpu（默认分支 main）
- 合并方式：rebase 合并后删除源分支（gh pr merge --rebase --delete-branch）
- 合并前必须得到用户在本会话明确确认，不得自动合并

## 第一步：检查（只读）

用 gh 命令只读检查（JachyBot 里通过 execute 委派 executor 执行），不要改本地仓库、不要合并：

- gh pr list -R jachy-h/hh-jianpu --state open --json number,title,author,isDraft,mergeable,mergeStateStatus,reviewDecision,statusCheckRollup,additions,deletions,changedFiles,headRefName,baseRefName,updatedAt,url
- 对每个 PR：gh pr diff <N> -R jachy-h/hh-jianpu --stat，必要时再看 gh pr diff <N> 的关键片段（输出截断，≤300 行）
- CI 从 statusCheckRollup 判断：passing / failing / pending

gh 路径先 which gh，找不到试 /opt/homebrew/bin/gh。

## 第二步：给建议并回复用户

微信排版：条目之间空行，≥3 条用 1./2./3. 编号，不用表格和代码围栏。

每条 PR：编号 + 标题 + 作者 + 改动规模 + CI/冲突状态 + 一句建议（建议合并 / 等 CI / 建议先改哪里）。

没有 open PR 时：回一句「hh-jianpu 暂无 open PR」（定时触发时也照发，不静默）。

## 冲突处理（见 conflict-rebase.md）

- 触发：mergeable=false，或 mergeStateStatus 为 CONFLICTING / DIRTY，或预检/复核报冲突
- 先读同目录 conflict-rebase.md 按清单走，不得临场自创；未触发冲突仍走上面的检查-合并路径

## 第三步：等待用户确认

- 用户回「合并 #N」/「合 #N」/「同意」→ 才执行合并
- 用户回「先不合」「跳过」→ 不动
- 没确认前不得合并，也不要去催

## 第四步：执行合并（用户确认后）

1. 复核：gh pr view <N> -R jachy-h/hh-jianpu --json state,isDraft,mergeable,mergeStateStatus,headRefName
   - 非 OPEN、是 DRAFT、或 mergeable 不是 MERGEABLE → 不合并，说明原因
2. 合并：gh pr merge <N> -R jachy-h/hh-jianpu --rebase --delete-branch（不加 --admin；必须先得到用户确认）
3. 验证：
   - gh pr view <N> -R jachy-h/hh-jianpu --json state,mergedAt,mergeCommit → state 应为 MERGED
   - gh api repos/jachy-h/hh-jianpu/git/ref/heads/<headRefName> --jq .ref → 确认源分支已删除（该 API 返回 404 即已删除）
4. 回报：已用 rebase 合并 #N，源分支 <name> 已删除。

## 禁止

- 不自动合并、不 force push（唯一例外：conflict-rebase.md 的 --force-with-lease）、不改 PR、不评论；用户确认合并后删除源分支
- 禁止无条件 --force、禁止 --admin；冲突时按 conflict-rebase.md 走清单，不得临场自创
- 命令输出若含凭据信息不复述
