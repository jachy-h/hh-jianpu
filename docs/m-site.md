# 哈哈简谱 M 站

M 站是 `/m/` 下的移动优先动态简谱入口，拥有独立的设计令牌、布局、组件与状态；解析、排版、播放、本地曲谱、音高和图片识谱能力复用仓库已有实现。

## 入口与路由

- 本地开发：`pnpm --filter @hh-jianpu/web dev` 后打开 `http://127.0.0.1:4000/m/`。
- `/m/`：曲谱发现首页。
- `/m/score/:id`：曲谱详情，支持 `?mode=read|listen|practice|assess`。
- `/m/practice`：乐器跟练、练习统计与记录。
- `/m/tools`：小工具及曲谱创建入口。图片识谱、节拍器、音准检测分别位于 `/m/tools/ocr`、`/m/tools/metronome`、`/m/tools/tuner`。
- `/m/library`：我的谱夹。
- `/m/editor`、`/m/editor/:id`：轻量源码编辑器与预览。
- `/m/profile`：偏好、备份与帮助。

HTML 入口是 `apps/web/m/index.html`，模块代码在 `apps/web/src/m/`。Vite 会生成 `dist/m/index.html` 及已知路由的静态壳；动态曲谱深链由 `404.html` 回退到 `/m/` 并通过 `__hh_fallback` 还原原始地址。

## 移动端自动跳转

- 手机小屏设备首次进入主站时，主应用 HTML 内联脚本会在页面渲染前判断并跳转；只在首次加载执行，不监听 `resize` / 横竖屏变化，也不会在页面内导航时再次触发。
- 跳转映射：`/` → `/m/`、`/score` → `/m/editor`、`/score/:id` → `/m/score/:id`、`/edit/:id` → `/m/editor/:id`；`/score/library/:category/:scoreId` 仅在曲谱属于 M 站精选内置曲谱时跳转。
- M 站无对应页面的内容（`/labs/*`、`/classroom/*`、`/help`、`/changelog`、`/score/community/*`、`/_/dashboard/*`）继续打开主站对应页面。
- 访问 `/?desktop=1` 后本会话留在桌面版；M 站「我的」里的桌面版入口使用该参数，避免循环跳转。

## 设计系统与文件

- `apps/web/src/m/m.css`：M 站色彩、字阶、间距、圆角、动效和全部响应式样式。浅色为纸白默认；夜间模式在根节点写入 `data-m-theme="dark"`。
- `apps/web/src/m/ui/index.tsx`：M 站通用 UI 基元（按钮、输入框、分段控件、底部抽屉、Toast）。这是独立移动设计系统的原生控件层，已在 `eslint.config.mjs` 中登记为共享控件原语目录。
- 字体使用自托管的 Noto Sans SC、JetBrains Mono；图标统一使用 Material Symbols Outlined。
- 曲谱渲染直接使用 `ScoreView`；播放使用 Web 的 Tone 播放适配器与 core `Player`。

## 数据与状态

- M 站偏好保存在 `hh-jianpu:m:prefs`，包括主修乐器、深浅模式、常亮、预备拍、收藏、最近浏览、单曲设置与练习记录。
- “我的曲谱”复用 Web 现有 `hh-jianpu-my-scores` 服务；同源 `/` 与 `/m/` 读写同一份本地谱库。
- 每首曲谱分别记忆播放速度、移调、排版字号、循环范围、伴奏音色、歌词开关与练习乐器。循环范围在曲谱小节数变少时会自动夹紧。
- 歌曲播完会把播放位置复位到开头，但不会用复位后的位置覆盖已完成进度；手动暂停或定位时可继续保存进度。

## 本版能力边界

- 已接入真实麦克风音高检测管线；无权限、无设备或非安全上下文时会明确提示。真实设备上的收音质量仍需要在手机浏览器中确认。
- 图片识谱复用浏览器内 OMR Worker，需要首次下载模型；识别结果可试听、编辑源码并导入我的谱夹。
- 按 v0.52.0 方案，暂不提供长图 / PDF 导出、意见反馈提交、账号云同步、社区发布或音频转简谱。
