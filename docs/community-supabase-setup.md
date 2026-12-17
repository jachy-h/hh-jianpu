# 社区分享的 Supabase 配置

## 应用数据库迁移

1. 新项目先运行[社区曲谱迁移](../supabase/migrations/20261214000000_community_scores.sql)。已经初始化过社区曲谱表的项目跳过这一步。
2. 运行[社区账号迁移](../supabase/migrations/20261214000001_community_accounts.sql)。迁移保留已有曲谱，新增邀请码、昵称和受邀账号发布权限。
3. 运行[默认昵称迁移](../supabase/migrations/20261214000002_community_default_nickname.sql)。注册时不再要求填写昵称，未填写时使用用户名作为展示昵称，之后可在「社区账号」修改。
4. 运行[邀请码可用性迁移](../supabase/migrations/20261214000003_community_invite_availability.sql)。新增 `community_invite_availability(p_hashes)` RPC，供「我的谱子」小黑猫气泡实时查询候选邀请码是否仍未使用；不返回整张邀请码表。
5. 运行[社区短码迁移](../supabase/migrations/20261216000000_community_short_ids.sql)。为已有社区曲谱回填 `c_...` 短码并更新发布 RPC 与 `community_score_feed` 视图；旧 UUID 链接仍可读取，新分享链接使用短码。
6. 在社区专用项目仍可登录现有用户的前提下，在 Authentication 关闭公开注册「Allow new users to sign up」，保留 Email provider 以使用 Supabase Auth 的密码登录。社区账号通过服务端注册，用户无需提供真实邮箱，也无需配置验证码模板。[Supabase Auth 开关说明](https://supabase.com/docs/guides/auth/general-configuration)

## 部署注册函数

在 Supabase Dashboard 的 Edge Functions 创建 `community-register`，部署 [index.ts](../supabase/functions/community-register/index.ts)。在该函数的详情中关闭网关 JWT 检查，以允许未登录用户提交邀请码。注册函数会验证邀请码，数据库在创建账号时核销邀请码。函数使用 Supabase 自带的 `SUPABASE_URL` 和服务端密钥，不需要向前端提供管理凭据。[Dashboard 部署方法](https://supabase.com/docs/guides/functions/quickstart-dashboard) · [函数 JWT 设置](https://supabase.com/kb/troubleshooting/edge-function-401-error-response)

如果已在本地登录 Supabase CLI，可从仓库根目录部署。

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

## 联调

在测试项目用两个不同的邀请码注册账号，注册表单只填写用户名、密码和邀请码，确认新账号的展示昵称默认为用户名。确认重复使用旧码无法注册，换一个浏览器用同一用户名密码可以登录并覆盖自己的同名曲谱，另一个账号必须改名。更新昵称后在未登录窗口确认社区列表和读谱页显示新昵称。可在测试数据库运行 [发布测试](../supabase/tests/community_scores.sql) 和 [账号测试](../supabase/tests/community_accounts.sql)，测试数据在脚本结束后回滚。
