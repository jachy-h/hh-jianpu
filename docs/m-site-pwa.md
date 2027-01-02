# M 站 PWA 可行性调研（v0.53.0）

调研日期：2027-01-02
对应计划：[v0.53.0-plan.md](v0.53.0-plan.md) · 进度：[v0.53.0-progress.md](v0.53.0-progress.md)
范围：`/m/` 移动站（`apps/web/src/m/`）能否作为 PWA 安装与离线存储。

## 一、结论

**有条件可行，建议按「可安装 + 离线应用壳」落地，不追求整站完整离线。**

1. **安装为独立窗口：可行，成本低。** 站点已 HTTPS、已有 192/512 图标和 `display: standalone` 的根 manifest；补齐 M 站专属 manifest 与 iOS meta 即可让 Android Chrome 从菜单安装、iOS 从「分享 → 添加到主屏幕」以独立窗口打开。
2. **离线存储：可行，但要限定范围。** M 站的精选曲谱、本地谱库、偏好、练习记录和播放逻辑都在本地；可离线打开应用壳、看内置/本地曲谱并播放。OMR 模型（约 25 MB）已有 Cache Storage，音色采样已有 IndexedDB 缓存，**都不应进入预缓存**。
3. **三个硬约束**：
   - 首次访问与首次识谱必须联网；Supabase 示例曲谱、统计上报和 `version.json` 不能缓存。
   - **iOS 添加到主屏幕后，本地存储与 Safari 隔离**（仅 cookie 会复制）：安装版里看不到 Safari 里的本地曲谱、偏好与练习记录，只能通过导出/导入迁移曲谱。
   - 独立窗口下的屏幕常亮（Wake Lock）、麦克风（音准检测）权限行为需要真机验收，不能只靠桌面模拟。
4. **不建议引入 `vite-plugin-pwa`**：项目已有「自写构建壳 + 版本检测」流程与三个独立 Vite 构建配置，轻量自写 Service Worker（构建期注入缓存清单）更贴合现有结构、无新增依赖；`vite-plugin-pwa` 仅在后续要完整的 Workbox 能力时再评估。

## 二、现状盘点

| 项目 | 现状 | 影响 |
| --- | --- | --- |
| manifest | `apps/web/public/site.webmanifest`：`name`/`short_name` 为「哈哈简谱」，只有 192/512 图标，`display: standalone`，无 `start_url`/`scope`/`id`/`lang` | 只在主站 `index.html` 引用；M 站 `apps/web/m/index.html` 没有引用；默认 scope 为根，会与主站共用一个安装身份 |
| 图标 | `android-chrome-192x192.png`、`android-chrome-512x512.png`（RGBA）、`apple-touch-icon.png`（180） | 缺少 opaque/maskable 图标；iOS 使用 apple-touch-icon，已存在 |
| M 站入口 | `apps/web/m/index.html`：`viewport-fit=cover`、`theme-color`、`apple-touch-icon`、构建注入 `app-version`/`app-build-id` | 已具备独立窗口与安全区基础；缺 manifest 链接与 iOS Web App meta |
| 构建与路由 | Vite 多入口（`app`/`labs`/`m`），`generate-app-shells.mjs` 生成 `/m/*` 静态壳和 `404.html`；动态深链 `/m/score/:id`、`/m/editor/:id` 走 `404.html` → `/m/?__hh_fallback=...` 还原 | 离线时需由 Service Worker 直接回退 `/m/` 壳，不能依赖 `404.html` |
| Service Worker | 全仓无 SW、无 PWA 插件 | 需新增注册与缓存策略，且只控制 `/m/`，不影响主站与实验室 |
| 部署 | GitHub Pages + S3/CloudFront；HTML 60s/no-cache，`assets` 一年 immutable，`omr`/`audio` 7 天 | 静态托管可直接放 `/m/sw.js` 且作用域自然为 `/m/`；GitHub Pages 不能自定义响应头，SW 文件必须放在 `/m/` 下 |
| 首屏资源 | M 入口 HTML 直接加载 JS/CSS 约 577 KB（未压缩）；`MApp` 等按需分块合计约 612 KB；字体自托管（`assets` 下 205 个 woff2 约 14 MB，Material Symbols 单个 3.8 MB）；OMR 26 MB、音频 2.4 MB | 预缓存只放 M 壳与入口块；字体、音频走运行时缓存 |
| 已有缓存 | OMR 资产用 Cache Storage `hh-jianpu-omr-assets-v1`；音色采样用 IndexedDB（30 天、20 MB LRU）；偏好 `hh-jianpu:m:prefs`、本地曲库 `hh-jianpu-my-scores`（与主站同源共享） | 新 SW 不复用也不清理这些缓存；用户数据只能读写页面侧 |
| 远程请求 | Supabase 示例曲谱 RPC（1.8s 超时，有 5 分钟本地缓存并回退内置）、站点/产品统计 RPC、GoatCounter、Cloudflare beacon | 这些请求必须 network-only 且失败不阻断；离线时静默失败或回退 |
| 更新检测 | `appUpdate.ts` + `version.json`（no-store）只接在主站 `WebUpdatePrompt`，M 站未接入 | SW 更新提示需要接到 M 站自身 UI，或与现有版本检测统一 |
| 产品边界 | `TODO.md` P2 已列「PWA 独立窗口」；M 站「我的」目前只有导出备份，无导入和安装入口 | 需要补安装引导；若做离线提示，也需补导入入口/文案 |

## 三、浏览器能力边界

| 能力 | Android Chrome | iOS Safari / 主屏幕 Web App |
| --- | --- | --- |
| 安装入口 | 浏览器菜单「安装应用」/地址栏安装按钮；Chrome 108+ 不再强制要求 SW | 只能「分享 → 添加到主屏幕」；无 `beforeinstallprompt`，需给操作指引 |
| manifest | 支持 `id`/`scope`/`start_url`/`display`/icons/maskable/shortcuts | 支持名称、图标、`display`、`start_url`、`scope`、`id`、`theme_color`；图标主要取 `apple-touch-icon`，不支持 `beforeinstallprompt` |
| Service Worker / Cache | 完整支持 | iOS 11.3+ 支持 SW 与 Cache Storage，行为基本一致 |
| 存储配额 | 按源配额（可用磁盘比例） | iOS 17+ 单源配额大幅放宽；主屏幕 Web App 数据与 Safari 隔离，且不受 Safari 7 天未访问清理限制；Safari 标签页未安装时会受 7 天脚本存储清理影响 |
| 独立窗口 | 支持，返回键/安全区正常 | 支持；`viewport-fit=cover` 已有；外部链接 `target=_blank` 以应用内 sheet 打开（带「完成」） |
| Wake Lock | 支持 | 历史上主屏幕 Web App 曾不支持/不稳定，需真机确认；M 站已有降级 |
| 麦克风（音准检测） | 支持（HTTPS） | 支持，但主屏幕 Web App 的授权可能按会话/时限失效，每次启动可能需重新授权 |
| 分享 | `navigator.share` 支持 | 支持（主屏幕 Web App 内可用） |
| 更新检查 | SW 可控 | SW 可控，注意 standalone 从后台切回时的激活时机 |

## 四、方案对比

| 方案 | 内容 | 收益 | 成本/风险 | 结论 |
| --- | --- | --- | --- | --- |
| A. 仅安装 | M 专属 manifest + meta + 安装引导，无 SW | 独立窗口、启动更快、图标正确 | 无离线；重复打开仍依赖网络和 HTTP 缓存 | 最低限度可做，但「存储成 PWA」体验不完整 |
| B. 安装 + 离线应用壳（推荐） | 方案 A + `/m/sw.js`：预缓存 M 壳/入口 JS/CSS/图标；运行时缓存哈希静态资源与字体/音频；导航回退 `/m/index.html`；network-only 远程接口；版本化缓存 + 更新提示 | 断网可打开首页/曲谱/谱夹/练习/工具壳，可看内置与本地曲谱并播放；首屏重复打开显著加快 | 需要处理锁文件（`/m/` 作用域）、更新切换、缓存预算、真机验收 | **推荐** |
| C. 完整整站离线 | 预缓存 OMR 模型、全部字体子集、全部音频、全站壳 | 理论上全功能离线 | 预缓存 40 MB+，安装/更新流量大、iOS 配额风险高；OMR 首识别仍需下载模型，收益低 | 不推荐；OMR/音频保持既有按需缓存 |

### 方案 B 关键设计

1. **两个安装身份，互不冲突**：主站根 manifest 补全 `id: "/"`、`scope: "/"`、`start_url: "/"`；新增 M 专属 manifest（如 `/m/manifest.webmanifest`，`id: "/m/"`、`start_url: "/m/"`、`scope: "/m/"`、`display: standalone`、`lang: "zh-CN"`），`apps/web/m/index.html` 引用它。同源不同页面各自引用不同 manifest 是标准行为，安装后互不覆盖；M 站安装图标可复用现有 192/512 并补一张 512 maskable（不透明白底/纸底色）。
2. **iOS meta**：`apple-touch-icon` 已有；补 `apple-mobile-web-app-title`，必要时保留 `apple-mobile-web-app-capable` 兼容旧 iOS；`theme-color` 可按深浅模式提供 media 版本。iOS 26 起添加到主屏幕默认按 Web App 打开，旧版本仍需 `display: standalone`。
3. **SW 位置与作用域**：放在 `apps/web/public/m/sw.js`（构建后 `/m/sw.js`），注册时 `scope: '/m/'`，只接管 `/m/` 页面。无需 `Service-Worker-Allowed` 响应头，适配 GitHub Pages；主站 `/`、`/labs/` 不受影响。SW 仍可缓存其控制页面请求的 `/assets/*` 共享哈希文件。
4. **缓存分层**：
   - **预缓存（构建期清单）**：`/m/index.html` 及已知 `/m/*` 静态壳、M 入口 JS/CSS 与其静态依赖、M manifest、图标；总量目标控制在约 1–2 MB（未压缩），避免把 14 MB 字体与 25 MB OMR 放进去。
   - **运行时缓存**：带哈希的 `/assets/*`（cache-first，可长期保留）；字体子集与 Material Symbols（cache-first，可设条目/体积上限）；音频沿用现有 IndexedDB `timbreCache`，不再重复缓存；OMR 沿用现有 Cache Storage。
   - **只走网络**：`/version.json`、Supabase（`/rest/v1`、`/functions/v1`）、GoatCounter、Cloudflare beacon 及其他跨域请求；失败时沿用页面现有回退逻辑（内置示例曲谱、静默失败）。
   - **不缓存大文件**：`/omr/*`、`/audio/*`、实验室与主站大块资源不预缓存。
5. **导航与深链**：SW 拦截 `/m/` 作用域内的导航请求；在线 `network-first`（超时回退缓存），离线回退缓存的 `/m/index.html`，保留原始 URL 交给 BrowserRouter 处理，不再依赖 `404.html`；`/m/score/:id`、`/m/editor/:id` 离线打开未缓存过的本地曲谱不存在时按现有 store 逻辑处理。注意 `__hh_fallback` 链接也在作用域内，需保证回退后路径还原正常。
6. **更新机制**：沿用构建期 `app-build-id` 作为缓存版本号；新 SW 安装后进入 waiting，由 M 站页面提示「发现新版本，点击刷新」（或复用/扩展 `WebUpdatePrompt` 到 M 站），用户确认后 `skipWaiting` + reload，激活时只清理旧版本 Cache Storage，**绝不清理 `localStorage`、IndexedDB 或 `hh-jianpu-omr-assets-v1`**。`version.json` 保持 network-only，避免「页面显示新版但命中旧缓存」或新旧 chunk 混用。M 站当前未接更新提示，实施时需补一个轻量提示条/弹层。
7. **安装引导与离线提示**：在 M 站「我的」增加「安装到桌面」入口：Android 捕获 `beforeinstallprompt` 后一键安装，其余情况给出菜单/分享操作说明；独立窗口下可隐藏该入口。离线时在工具/识谱等依赖网络入口给出降级文案，不阻塞看谱与播放。
8. **存储与配额**：可在合适时机调用 `navigator.storage.persist()` 申请持久化（Android 生效，iOS 不支持也无害）；运行时缓存设上限并用 `navigator.storage.estimate()` 提示占用；确保新 SW 不会因缓存超限导致整个安装失败（预缓存列表分批容错）。

## 五、风险与待验证项

| 风险 | 说明 | 应对/验证 |
| --- | --- | --- |
| iOS 数据隔离 | 添加到主屏幕后与 Safari 本地数据隔离，Safari 里的本地曲谱/练习记录/偏好不会带过去 | 产品文案提前说明；补「导入备份」入口与导出/导入闭环；真机验证 |
| iOS 独立窗口 Wake Lock | 可能无法保持常亮，或切后台后失效 | 真机验收看谱常亮；不支持时保持现有静默降级 |
| iOS 麦克风权限 | 主屏幕 Web App 授权可能每次启动/超时失效 | 真机验收音准检测首次与再次进入的授权流程与文案 |
| SW 更新混用分块 | 新旧 JS/CSS 混用或缓存旧 `version.json` | 版本化缓存 + 等待用户确认 + 清理旧缓存 + `version.json` 不缓存 |
| 双 manifest 混淆 | 主站与 M 站图标/名称/启动页可能串用 | 明确 `id`/`scope`/`start_url`，分别验收安装身份 |
| 离线导航回退 | GH Pages/S3 的 `404.html` 与 SW 回退叠加 | 真机验证 `/m/`、`/m/library`、`/m/score/:id` 在线/离线直达 |
| 安装版无更新入口 | M 站目前没有更新提示 | 实施时补 M 站更新提示并验收 |
| 缓存占用 | 字体 14 MB、Material Symbols 3.8 MB、OMR 26 MB | 预缓存只放壳；字体/音频设缓存上限；不重复缓存 OMR/音色 |

## 六、建议落地拆分（后续版本，另行确认）

| 阶段 | 内容 | 预估 |
| --- | --- | --- |
| S1a 可安装 | M 专属 manifest（含 maskable 图标）、M 入口 meta、主站 manifest 补全、安装引导与独立窗口基础验收 | 0.5–1 人日 |
| S1b 离线应用壳 | `/m/sw.js`、构建期预缓存清单、运行时缓存策略、离线导航回退、M 站更新提示 | 2–3 人日 |
| S1c 验收与边界 | 真机矩阵验收、iOS 导入/数据隔离说明、离线降级文案、缓存占用提示 | 1–2 人日 |

**真机验收清单（实施阶段执行）**：iPhone SE / iPhone 15 Pro / Android 360dp 与横屏；Android 安装与 iOS 添加到主屏幕；断网打开 `/m/`、`/m/library`、`/m/score/:id` 并播放内置/本地曲谱；断网工具页降级提示；发布新版本后的更新提示、确认后不丢本地曲谱/偏好/练习记录、旧缓存清理；独立窗口安全区、状态栏、返回手势、常亮、麦克风授权、分享。

## 七、调研说明

本报告基于仓库现状（构建产物、入口、构建脚本、部署 workflow、现有缓存与更新实现）与公开的 Chrome / WebKit / PWA 能力资料整理；未修改业务源码、未新增依赖、未启动服务。浏览器行为随系统版本变化，最终以实施阶段真机验收为准。
