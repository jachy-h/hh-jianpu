# Web 前端版本更新提示方案

2026-12-07 · 已实现，待随 v0.9.1 发布

## 结论

不直接在浏览器里请求 GitHub，而是在构建时生成一个同源静态文件 `version.json`，只保存版本号和构建指纹。页面启动后立即请求它，并和当前页面内嵌的构建指纹比较；不一致时弹出非阻塞提示，用户确认后用带查询参数的地址重新加载。

三个关键点：

1. **检测源用同源 `version.json`，不用 GitHub API。** 它代表“当前实际部署的内容”，没有限流、跨域、代理和分支错位问题。
2. **请求必须同时做两层缓存绕过。** `fetch(..., { cache: 'no-store' })` 绕过浏览器 HTTP 缓存，URL 加时间戳查询参数绕过 Cloudflare / GitHub Pages 的边缘缓存。
3. **确认后不能用 `location.reload()`。** 普通刷新可能继续命中 `index.html` 的 10 分钟缓存；必须换一个带查询参数的 URL，让浏览器和 CDN 都把它当成新地址。

## 1. 现状

部署链路：推送 `v*` 标签 → GitHub Actions 构建 → GitHub Pages。

线上响应头实测：

```text
cache-control: max-age=600
x-cache: HIT
```

- `index.html` 没有内容 hash，是版本入口，缓存 600 秒。
- `assets/index-*.js`、`assets/index-*.css` 有内容 hash，但同样带 `max-age=600`。
- 当前没有 Service Worker，所以不存在 SW 缓存层。
- 站点前面有 Cloudflare；带随机查询参数的请求实测为 `x-cache: MISS`，能回到源站。

因此：

- 用户在部署后 10 分钟内普通刷新，可能继续拿到旧的 `index.html`，于是继续加载旧 hash 的 JS。
- 一旦 `index.html` 是新的，它引用的 hash 资源一定是新的，不需要额外清理 assets。
- 问题集中在“如何发现 `index.html` 已更新”和“如何强制拿到新的 `index.html`”。

## 2. 为什么不直接请求 GitHub

| 方案 | 问题 |
| --- | --- |
| `api.github.com` 查最新 tag / release | 未登录限流 60 次/小时/IP；共享出口 IP 很容易打满；部分网络访问不稳定；当前只有 tag 没有 release，`releases/latest` 不可用 |
| `raw.githubusercontent.com` 读 `version.json` | 读的是仓库分支内容，不是“本次部署的内容”；构建失败、回滚或部署延迟时会误报 |
| `git ls-remote` | 浏览器无法执行 |
| 直接读 GitHub Pages 的 `index.html` | 仍然是跨域/缓存问题，且要解析 HTML，不如同源小文件直接 |

**结论：GitHub 只负责触发部署，不应该成为运行时的版本查询接口。** 同源 `version.json` 与部署产物一起原子发布，最准确。

## 3. 方案总览

```text
构建时
  package.json version + CI build id
        │
        ├─→ dist/version.json          { version, buildId }
        └─→ dist/index.html <meta>     app-version / app-build-id

运行时
  页面加载
        │
        ├─ 读取当前 meta 中的 buildId
        └─ fetch(`/version.json?t=...`, { cache: 'no-store' })
                │
                ├─ buildId 相同 → 无操作
                └─ buildId 不同 → 显示「发现新版本」
                                        │
                                        ├─ 稍后 → 本次页面内不再提示
                                        └─ 立即刷新 → location.replace(`当前地址?__v=<新 buildId>`)
                                                          │
                                                          └─ 新 index.html → 新 hash assets → 完成更新
```

## 4. 构建期：生成版本指纹

### 4.1 `version.json`

```json
{
  "version": "v0.9.0",
  "buildId": "f2c459a-1234567890"
}
```

- `version` 用于展示，来自根 `package.json`，与 `APP_VERSION` 保持一致。
- `buildId` 用于比较。优先使用 GitHub Actions 的 `GITHUB_SHA` + `GITHUB_RUN_ID`，本地构建回退到时间戳。
- 只比较是否**不同**，不比较大小。回滚部署也应该提示，因为线上内容确实变了。

### 4.2 Vite 插件

在 `apps/web/vite.config.ts` 增加一个构建插件，同时做两件事：写入 `version.json`，在 `index.html` 注入 meta。

```ts
import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

const rootPackage = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as { version: string };

const buildId = process.env.GITHUB_RUN_ID
  ? `${(process.env.GITHUB_SHA ?? '').slice(0, 7)}-${process.env.GITHUB_RUN_ID}`
  : Date.now().toString(36);

const versionInfo = {
  version: `v${rootPackage.version}`,
  buildId,
};

function appVersionPlugin(): Plugin {
  return {
    name: 'hh-jianpu:app-version',
    transformIndexHtml(html) {
      return html.replace(
        '</head>',
        [
          `    <meta name="app-version" content="${versionInfo.version}" />`,
          `    <meta name="app-build-id" content="${versionInfo.buildId}" />`,
          '  </head>',
        ].join('\n'),
      );
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'version.json',
        source: JSON.stringify(versionInfo),
      });
    },
  };
}
```

挂到 `plugins` 数组即可。`release.sh` 不需要改：它已经会更新根 `package.json` 的版本号，构建时自动读取。

注意：

- 不要手工在 `public/version.json` 维护版本号，容易和实际构建脱节。
- `build:web` 里的 lab-3d 构建使用独立配置；如果它不需要更新提示，不必挂这个插件。
- `build:desktop` 也会走同一份 web 代码，但运行时会跳过检查，`version.json` 留在 `desktop-dist` 里无害。

## 5. 运行期：检查版本

新增 `apps/web/src/services/appUpdate.ts`，把纯逻辑和副作用分开，便于测试。

```ts
export interface AppVersionInfo {
  readonly version: string;
  readonly buildId: string;
}

const CURRENT_BUILD_ID =
  document.querySelector('meta[name="app-build-id"]')?.getAttribute('content') ?? '';
const CURRENT_VERSION =
  document.querySelector('meta[name="app-version"]')?.getAttribute('content') ?? '';

const VERSION_FILE = `${import.meta.env.BASE_URL}version.json`;

export function isRemoteBuildDifferent(latest: AppVersionInfo): boolean {
  // buildId 都存在时以 buildId 为准；回退到版本号比较。
  if (CURRENT_BUILD_ID && latest.buildId) {
    return latest.buildId !== CURRENT_BUILD_ID;
  }
  return latest.version !== CURRENT_VERSION;
}

export async function fetchLatestVersion(signal?: AbortSignal): Promise<AppVersionInfo | null> {
  try {
    const url = new URL(VERSION_FILE, window.location.origin);
    // 绕过浏览器缓存（no-store）和 CDN 缓存键（时间戳查询参数）。
    url.searchParams.set('t', Date.now().toString(36));

    const response = await fetch(url, {
      cache: 'no-store',
      signal,
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return null;

    const value: unknown = await response.json();
    if (!isAppVersionInfo(value)) return null;
    return value;
  } catch {
    // 离线、被拦截、返回 HTML 等一律静默失败。
    return null;
  }
}

function isAppVersionInfo(value: unknown): value is AppVersionInfo {
  if (typeof value !== 'object' || value === null) return false;
  const info = value as Record<string, unknown>;
  return typeof info.version === 'string' && typeof info.buildId === 'string';
}
```

## 6. 检查时机

用一个小 hook 管理，避免每个页面各写一套。

| 时机 | 说明 |
| --- | --- |
| 页面挂载后立刻 | 满足“刷新后立刻请求”；不阻塞首屏渲染 |
| 每 10 分钟 | 页面长期打开时也能收到更新 |
| 标签页重新可见 | `visibilitychange`，回到前台时补查一次 |
| 网络恢复 | `online` 事件，弱网/离线后补查 |

节流规则：

- 同一时间只允许一个请求在飞。
- 非强制检查之间至少间隔 60 秒，避免 `focus` / `visibilitychange` 连续触发。
- 只在 `import.meta.env.PROD` 且 `import.meta.env.MODE !== 'desktop'` 时启用。
- 桌面端已有 Tauri updater，不要和 Web 提示重复。
- 小工具是独立应用，不引入这个模块。

示意：

```ts
const CHECK_INTERVAL_MS = 10 * 60 * 1000;
const MIN_CHECK_GAP_MS = 60 * 1000;

const supported =
  import.meta.env.PROD &&
  import.meta.env.MODE !== 'desktop' &&
  CURRENT_BUILD_ID !== '';
```

## 7. 提示与刷新

### 7.1 提示 UI

建议用非阻塞浮层，而不是模态框：

```text
┌──────────────────────────────────────────┐
│ 发现新版本 v0.9.1                        │
│ [立即刷新]  [稍后]                       │
└──────────────────────────────────────────┘
```

- `role="status"` + `aria-live="polite"`，屏幕阅读器能感知。
- 固定右下角或顶栏下方居中，`z-index` 高于普通内容；移动端留安全区。
- “稍后”只在当前页面实例内记住被忽略的 `buildId`，不写 `localStorage`。用户下次刷新仍会被提醒，符合“每次刷新都检查”的目标。
- 如果离线或“稍后”后又有新构建，新的 `buildId` 会重新触发提示。

文案建议：

- 版本不同：`发现新版本 vX.Y.Z`
- 版本号相同但构建不同：`页面有更新`
- 按钮：`立即刷新` / `稍后`

### 7.2 强制刷新

```ts
export function buildReloadUrl(href: string, buildId: string): string {
  const url = new URL(href);
  url.searchParams.set('__v', buildId);
  return url.toString();
}

export function reloadToLatest(buildId: string): void {
  // 保留 pathname 和 hash；HashRouter 的当前路由不会丢。
  window.location.replace(buildReloadUrl(window.location.href, buildId));
}
```

为什么不用 `location.reload()`：

- `index.html` 的 `max-age=600` 仍在有效期内，普通刷新会继续使用缓存副本。
- `reload(true)` 已废弃，且不能可靠绕过 HTTP 缓存。
- 换查询参数后，CDN 和浏览器都会把它视为新的资源地址，重新回到源站取最新的 `index.html`。

补充：

- 使用 `replace` 而不是 `assign`，避免用户点返回又回到旧版本页面。
- `?__v=` 在 hash 之前，`/#/edit/xxx` 会变成 `/?__v=...`，`#/edit/xxx` 原样保留。
- 页面卸载时 store 已有 `pagehide` → `flushPendingEdit()`，未保存的编辑会先落盘；仍建议在保存中或保存失败时不自动刷新，只由用户点击确认。
- 可选：新页面加载成功且 buildId 匹配后，用 `history.replaceState` 去掉 `__v`，保持地址栏干净。

## 8. 边界情况

| 情况 | 处理 |
| --- | --- |
| 首次上线本功能 | 旧版本代码里没有检查逻辑，无法自我唤醒；最多等一次 10 分钟缓存过期或用户手动刷新。这是无法避免的一次性引导成本 |
| CDN 已出新 `version.json`、`index.html` 还没生效 | 带 `__v` 的刷新仍会回源；若仍拿到旧页面，可在 `sessionStorage` 记录本次刷新目标和时间，2 分钟内不重复弹窗，避免循环 |
| 回滚部署 | 用 `!==` 比较，不用 semver 大于，回滚同样提示 |
| 离线 / 接口 404 / 返回 HTML | `catch` 后静默，不打扰用户 |
| 多标签页 | 每个标签页独立检查；一个标签页刷新后，其他标签页下次检查时提示 |
| 页面处于 bfcache 恢复 | hook 的定时器和 `visibilitychange` 会继续工作 |
| 未来引入 Service Worker | 本方案失效，需要额外 `registration.update()`、`skipWaiting()` 和清 Cache Storage；当前项目没有 SW |
| Cloudflare 以后忽略查询参数 | 给 `/version.json` 和 `/index.html` 配 Cache Rule 绕过缓存；目前实测查询参数能 MISS |
| base 路径变化 | 用 `import.meta.env.BASE_URL` 拼 `version.json`，不要硬编码根路径 |
| 构建产物是旧版本号但内容更新 | `buildId` 兜底；只比版本号会漏报 |

## 9. 验收

构建产物：

1. `pnpm build:web` 后，`apps/web/dist/version.json` 存在，内容与 `package.json` 一致。
2. `apps/web/dist/index.html` 里有 `app-version` 和 `app-build-id` meta。
3. `version.json` 里的 `buildId` 与 `index.html` meta 完全一致。

线上缓存：

```bash
curl -sI "https://hh-jianpu.jinyu.cool/version.json?t=$(date +%s)" | grep -iE 'HTTP|cache-control|x-cache'
```

期望 200，且查询参数请求为 `MISS` 或至少能拿到新内容。

浏览器场景：

1. 打开旧版本页面，部署新标签；不刷新，10 分钟内应出现提示。
2. 点击“立即刷新”，TopBar 版本号变为新版本，当前 hash 路由保持不变。
3. 已经是新版本时不显示提示。
4. 点击“稍后”后本页不再出现；手动刷新后如果仍是旧版本，会再次提示。
5. 开发模式 `/` 和桌面版不发起 `version.json` 请求。
6. 断网时无提示、无未捕获异常。
7. 编辑器有未保存内容时点击刷新，`pagehide` 能完成落盘。

单元测试（Vitest）：

- `isRemoteBuildDifferent`：buildId 不同 → true；buildId 相同 → false；缺 buildId 时回退版本号。
- `buildReloadUrl`：保留 pathname、query 和 hash；覆盖已有 `__v`。
- `fetchLatestVersion`：200 合法 JSON、404、非 JSON、网络异常四种分支。

## 10. 备选方案对比

| 方案 | 评价 |
| --- | --- |
| **A. 同源 `version.json`（推荐）** | 体积最小，语义清晰，和部署产物原子一致；只多一个构建插件和一个小模块 |
| B. 在 `index.html` 注入 buildId，fetch 首页并解析 meta | 不用新增静态文件，但每次检查要下载并解析整页 HTML，耦合 DOM 结构；适合不想加文件的场景 |
| C. 请求 GitHub API / raw 文件 | 有限流、跨域、网络和“仓库 ≠ 部署”问题，不推荐 |
| D. 引入 Service Worker 做更新管理 | 能力更强，但会引入一整套缓存生命周期和首屏离线策略，当前项目没有必要 |

如果只想用最小改动，可以先做 A 的简化版：`version.json` 只放 `version`，比较版本号。当前部署严格由 `v*` 标签触发，版本号每次都会变，已经够用；`buildId` 是为了覆盖同版本重部署和回滚这类边界。

## 11. 实施清单

| 文件 | 改动 |
| --- | --- |
| `apps/web/vite.config.ts` | 新增 `appVersionPlugin`，生成 `version.json` 和 meta |
| `apps/web/src/services/appUpdate.ts` | 新文件：读取当前指纹、请求远端版本、比较、构造刷新 URL |
| `apps/web/src/hooks/useWebUpdate.ts` | 新文件：挂载检查、定时检查、可见性/网络恢复检查、节流 |
| `apps/web/src/components/WebUpdate/WebUpdatePrompt.tsx` | 新文件：提示浮层、立即刷新/稍后 |
| `apps/web/src/App.tsx` | 挂载 `<WebUpdatePrompt />` |
| `apps/web/src/__tests__/appUpdate.test.ts` | 新文件：纯函数和 fetch 分支测试 |
| `docs/plans/2026-12-07-web-version-update-prompt.md` | 本设计稿 |

工作量预估：半天以内，主要是 UI 细节和一次真实部署验证。

建议按以下顺序落地：

1. 先加构建插件，确认 `dist/version.json` 和 meta 正确。
2. 再加检测模块和单测，确认不会在 dev / desktop 触发。
3. 最后接 UI，部署两个相邻版本做一次真实缓存场景验证。

## 实施结果

- 构建插件：`apps/web/vite-plugin-app-version.ts`，已生成 `dist/version.json` 并注入两个 meta。
- 检测逻辑：`apps/web/src/services/appUpdate.ts`。
- 检查时机与节流：`apps/web/src/hooks/useWebUpdate.ts`。
- 提示 UI：`apps/web/src/components/WebUpdate/WebUpdatePrompt.tsx`，挂在 `App.tsx`。
- 回归测试：`apps/web/src/__tests__/appUpdate.test.ts`，覆盖比较、缓存参数、异常响应和刷新地址。
- `pnpm --filter @hh-jianpu/web test`、`pnpm --filter @hh-jianpu/web lint`、`pnpm build:web` 已通过。
- 构建产物版本号仍由根 `package.json` 决定；发布 v0.9.1 时用 `./scripts/release.sh 0.9.1` 统一更新版本并归档 CHANGELOG。

