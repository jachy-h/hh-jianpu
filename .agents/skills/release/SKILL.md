---
name: release
description: "创建版本发布 - 确认版本号、处理工作区改动、更新版本与 CHANGELOG、测试、构建、创建版本分支并推送"
compatibility: copilot,opencode,qwen,claude
metadata:
  audience: maintainers
  workflow: github
---

# Release Skill - 版本发布

自动化版本发布流程：确认版本号 → 处理工作区改动 → 更新版本与 CHANGELOG → 质量门禁 → 构建 → 提交、创建版本分支并推送到 `origin`。

## 什么时候使用

- 用户说「发布新版本 / 发版 / release」时，统一执行本流程，不要手工改版本号或单独创建版本分支
- **发布版本跟随文档版本，可以跳版本**：脚本会读取 `docs/` 中最高版本号的 `docs/vX.Y.Z-*.md` 文档版本作为基准，不能发布低于该版本的版本号。例如文档已到 `v0.28.6`、当前包版本为 `0.28.3` 时执行 `patch` 发布，目标应为 `0.28.6` 而不是 `0.28.3`；只有文档版本不高于当前版本时才正常按语义化递增
- **默认 patch**：用户只说「发布新版本 / 发版 / release」而未指定版本类型时，一律按 `patch` 执行；新增需求或功能较多也不自行升级 minor。
- **minor / major 仅在用户明确指定时使用**：只有用户明确说明 `minor` / `major`（或直接指定目标版本号）时才使用对应版本类型。
- `skill: release patch` — 补丁版本（如 1.0.0 → 1.0.1；若文档版本更高则跟随文档版本）
- `skill: release minor` — 小版本（如 1.0.0 → 1.1.0；仅用户明确指定时；若文档版本更高则跟随文档版本）
- `skill: release major` — 大版本（如 1.0.0 → 2.0.0；仅用户明确指定时；若文档版本更高则跟随文档版本）

---

## 工作流程

### 步骤 1：确认 CHANGELOG [Unreleased] 已填写

打开 `CHANGELOG.md`，确保 `## [Unreleased]` 下方有本次发布的内容描述。

### 步骤 2：运行发布脚本

脚本会先确认版本号；如果工作区有未提交内容，会列出改动并询问是否先提交（选择提交时会 `git add -A` 后提交，可自定义提交信息）。

```bash
# 人工交互模式（会询问是否确认发布版本号、是否先提交工作区改动）
./scripts/release.sh [patch|minor|major]

# AI Agent / 非交互模式（跳过确认；工作区不干净时直接中止）
./scripts/release.sh [patch|minor|major] --yes

# 指定目标版本并关联 issue
./scripts/release.sh 0.7.1 --yes --issue=3

# 只本地提交和创建版本分支，不推送（发布前验证）
./scripts/release.sh [patch|minor|major] --no-push
```

脚本自动执行：
1. 计算并确认新版本号：`patch` / `minor` / `major` 先按语义化递增，若低于 `docs/vX.Y.Z-*.md` 中的最高文档版本则直接采用该文档版本（允许跳版本）；显式指定 `X.Y.Z` 时低于最高文档版本会中止
2. 工作区有改动时询问是否先提交；`--yes` 模式要求工作区干净
3. 更新版本文件：`package.json`、`packages/core/package.json`、`apps/web/package.json`
4. 更新 `apps/web/src/config.ts`（版本号 + 发布日期）
5. 将 `CHANGELOG [Unreleased]` 内容归档到新版本下，恢复空 `[Unreleased]`
6. 运行完整质量门禁（`pnpm lint`、`pnpm build:core`、`pnpm test`）
7. 构建项目（`pnpm build`）
8. 提交版本文件，生成 `chore: release vX.Y.Z`；`--issue=N` 将 `Refs #N` 写入提交正文
9. 创建版本分支 `vX.Y.Z`
10. 推送当前分支与版本分支到 `origin`；传入 `--no-push` 时跳过推送，只保留本地 commit 与版本分支

### 步骤 3：确认推送结果

脚本会自动推送；失败时按 Git 提示处理（如先拉取远端更新）后重新推送：

```bash
git push origin <branch>
git push origin refs/heads/v{x.y.z}
```

---

## 发布前检查清单

- [ ] `CHANGELOG.md` 的 `[Unreleased]` 部分已填写
- [ ] 目标版本已与 `docs/` 中最高 `docs/vX.Y.Z-*.md` 文档版本对齐，不高于当前版本的旧号不会被误发布
- [ ] 本地测试可通过：`pnpm test`

---

## 注意事项

1. 测试失败脚本会中止，修复后从步骤 2 重新运行
2. `--yes` 标志供 AI Agent 或 CI 使用，人工发布建议不加，方便确认版本号；该模式不会自动提交工作区改动
3. 大版本发布前与团队确认
4. 推送失败时，提交和版本分支已在本地生成；处理远端冲突后重新执行推送命令即可
5. `--no-push` 用于本地验证发布流程；确认 commit 和版本分支无误后，再手动执行 `git push --atomic origin <branch> refs/heads/vX.Y.Z`

## 撤销发布

```bash
git branch -D v{x.y.z}
git push origin :refs/heads/v{x.y.z}
git reset --hard HEAD~1
```
