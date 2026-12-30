# PR 冲突处理：本地 rebase 解冲突并安全强推

配套 SKILL.md 使用。仓库 jachy-h/hh-jianpu；gh 先 which gh，找不到用 /opt/homebrew/bin/gh。

## 触发条件

满足任一才进本流程：

1. gh pr view <N> -R jachy-h/hh-jianpu --json mergeable,mergeStateStatus 里 mergeable=false
2. mergeStateStatus 是 CONFLICTING 或 DIRTY
3. 预检或合并复核报冲突

都不满足：照 SKILL.md 的检查-合并路径走，不要进本流程。

## 一、只读判定（不动仓库，禁止写工作树/分支/文件）

1. git fetch origin
2. gh pr view <N> -R jachy-h/hh-jianpu --json headRefName,headRefOid → 记下 headRef 与 head sha
3. git merge-base origin/main origin/<headRef> → 记为 BASE
4. git diff --name-only $BASE origin/<headRef> → PR 自己改动的文件范围
5. 找冲突文件（只读，只往对象库写树对象）：git merge-tree --write-tree origin/main origin/<headRef>，输出里列出的冲突文件即冲突集合
6. 判定责任：冲突文件是否落在第 4 步的 PR 改动范围内、是不是我方（PR 一侧）改动引起的。属于我方改动造成的冲突才继续；不是我方（冲突在 PR 没碰过的文件上）→ 停下回报，不要动手

只读阶段整段禁止写文件、切分支、改 HEAD。

## 二、动手前的前置（缺一不做）

1. 建本地备份分支，指向 rebase 前的 head sha：git branch backup/pr-<N>-<YYYYMMDD-HHmm> <head-sha>（只本地，不推 origin）
2. 绝不在 main 上操作；rebase 只在 PR 源分支或其临时分支上做
3. 绝不删除 PR 源分支（删源分支只由合并流程在合并后做；口径同 SKILL.md：fork PR（isCrossRepository=true）主仓删不到 fork 源分支，需 fork 侧删除或作者自行清理）
4. 确认没别人在这条分支上工作：看 PR updatedAt 与远端 sha，有疑虑先问用户
5. 临时文件口径同 SKILL.md「不落盘优先」：默认管道 / 进程内处理不落盘；确需临时目录时知悉 rm -rf 绝对路径会被权限策略拦截（Denied by policy: rm -rf /*），不承诺清理，结果里显式声明残留路径（相对路径或占位形式）

## 三、rebase

1. git fetch origin，然后 git checkout <headRef>（或 git checkout -b tmp/pr-<N>-rebase origin/<headRef>）
2. git rebase origin/main
3. 逐文件解冲突：读懂两边意图，保留双方有效改动，删干净冲突标记
4. git add <file> → git rebase --continue，循环到 rebase 完成
5. 不要跳过提交（不用 --skip），不要放弃提交；每个 commit 都要留下
6. 冲突语义看不懂、同一行两边都要改且无法判断 → git rebase --abort 回到原状并回报，不要猜

## 四、复核（不通过不许推）

1. git range-diff $BASE <rebase前head-sha> <rebase后head-sha>（等价：git range-diff origin/main <old-sha> <new-sha>），逐 commit 核对补丁内容与 PR 意图未被改写，只允许冲突处的必要调整
2. git log --oneline $BASE..HEAD 核对没有多出或丢失 commit
3. 按仓库惯例补跑检查，脚本名先 cat package.json 确认真实存在：pnpm lint、pnpm test，必要时 pnpm build（仓库根 package.json 没有 typecheck 脚本，别写不存在的命令名）
4. 检查失败就修好重跑；仍失败停下回报，不许带红推送

## 五、推送（只允许 force-with-lease）

1. git ls-remote origin refs/heads/<headRef> → 记下远端实际 sha 为 <expected-sha>；它必须等于本次 rebase 前的 head sha，不一致说明有人推过，停下回报
2. git push --force-with-lease=refs/heads/<headRef>:<expected-sha> origin <local>:refs/heads/<headRef>
   本地分支名就是 <headRef> 时写：git push --force-with-lease=refs/heads/<headRef>:<expected-sha> origin <headRef>:refs/heads/<headRef>
3. 被分支保护拒绝（protected branch / force-push 被拒）→ 停下回报，不要绕；退路是换新分支重开 PR

## 六、合并后复查

1. gh pr view <N> -R jachy-h/hh-jianpu --json state,mergeable,mergeStateStatus,statusCheckRollup → mergeStateStatus 不再 CONFLICTING/DIRTY，CI 恢复跑起来/转绿
2. 核对没有意外多出的提交：git log --oneline $BASE..origin/<headRef>
3. 随后回 SKILL.md 原流程：等用户明确确认，再 gh pr merge <N> --rebase --delete-branch，并核对源分支已删除（fork 例外：isCrossRepository=true 时主仓删不到 fork 源分支，预期 404 而 fork 上分支仍在，不把 404 当已删干净，按 SKILL.md 提示「这是 fork PR，源分支需要作者在自己仓库删除」）

## 红线

- 禁止无条件 --force（-f）；只允许带 --force-with-lease=refs/heads/<headRef>:<expected-sha> 的强推
- 禁止 --admin
- 不删除 PR 源分支（删源分支只由合并流程在合并后用 --delete-branch 做；fork PR 见 SKILL.md 的 fork 例外）
- 不落盘优先，不承诺清理临时文件（口径同 SKILL.md）
- 分支保护拒绝 force-push 就停下回报，退路是换新分支重开 PR
- rebase 前确认没别人在该分支上工作
- rebase 后必须跑 range-diff 才能推
- 只读判定阶段不动仓库

流程来自 PR #11 实践，对应任务 task_3687b166 / task_0d07b0b3 / task_b380bff1 / task_1fc61642。
