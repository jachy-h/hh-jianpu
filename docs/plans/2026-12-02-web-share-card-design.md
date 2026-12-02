# Web 分享卡功能设计

2026-12-02 · Phase 1 + Phase 2 已实现（多尺寸、二维码、单曲分享；埋点暂缓）

## 一、目标与边界

**目标**：让用户把当前曲谱生成一张可直接发到微信 / 小红书 / 群聊的练习卡，补上 Web 端「带走」和「传播」的能力。

**约束**：

- 主线是网页简谱编辑器。
- 数据保持本地优先：分享卡在浏览器本地生成，不上传曲谱、不需要登录。
- 公共曲库授权问题暂不处理。
- 第一版不做真正的「在线分享链接」，避免再次出现 `/edit/:id` 这种仅本机有效的假分享链接。

**成功标准**：

- 用户在编辑器内 3 步内拿到图片：点「分享」→ 预览 → 下载/系统分享。
- 生成失败有明确提示，不出现空白图片。
- 图片在手机和桌面都能看清曲谱与标题。
- 不引入第二套曲谱渲染逻辑。

## 二、入口与流程

### 入口

当前入口：

- 编辑器顶栏右侧「分享」按钮，和「复制 Prompt」「帮助」并列；
- 「我的谱谱」每首曲谱操作区的「分享」。

后续可加：

- 播放结束后的「分享本次练习卡」。

曲谱解析失败、没有音符、或还在加载时，按钮禁用，并提示原因。

### 流程

```text
点击「分享」
  ↓
弹窗打开，先在本地生成默认 3:4 分享卡
  ↓
显示预览 + 尺寸切换 + 三个操作：下载图片 / 系统分享 / 复制图片
  ↓
成功：toast「已生成分享卡」
失败：弹窗内显示错误 + 重试
```

不自动打开系统分享，避免用户还没看清图片就被系统面板打断。

## 三、分享卡内容

默认比例为 **3:4，900×1200**，与 minitool 现有练习卡保持一致；可切换：

- `3:4` 900×1200：小红书 / 朋友圈；
- `1:1` 1080×1080：方图；
- `9:16` 1080×1920：故事 / 竖屏。

```text
┌──────────────────────────────┐
│ 哈哈简谱 · 动态简谱            │
│                              │
│ 今日，练这一首                │
│ 《小星星》                    │
│ 1=C    4/4    ♩=80           │
│ ───────────────────────────  │
│                              │
│   [曲谱前 1–2 行，真实渲染]    │
│   含歌词时保留歌词             │
│                              │
│   ▌示意高亮 · 曲谱节选         │
│                              │
│ 粘贴简谱，跟着音符一起练        │
│ hh-jianpu.jinyu.cool         │
└──────────────────────────────┘
```

规则：

- 标题取 `score.metadata.title`，为空时用「未命名曲谱」。
- 元信息显示调号、拍号、原谱速度。
- 曲谱节选优先取前 2 行；双声部取第一组上下行，避免卡片过高。
- 高亮和进度条只做「示意」，必须标注，不能让人误以为图片会播放。
- 页脚固定放产品名和站点地址，不放曲谱 ID、不放本地存储 ID。
- 右下角二维码指向站点首页，不携带本地曲谱 ID；加载失败时卡片仍可生成。

## 四、技术方案

### 4.1 抽出共享实现，避免两套渲染

现有 `apps/minitool/src/adapters/container/share.ts` 已经有：

- `createScoreExcerpt(score)`：用 `createLayout` + `MeasureView` 渲染 SVG；
- `createShareImage(name, score)`：把 SVG 画到 canvas。

Web 不应复制一份。建议：

1. 把这两个函数迁到 `packages/score-view/src/share-card.tsx`；
2. 由 `@hh-jianpu/score-view` 导出；
3. minitool 改为从共享包导入，保持现有行为不变；
4. Web 直接复用同一套渲染。

这样分享卡和谱面使用同一套 `MeasureView`，不会出现「分享图里的音符和页面里不一样」。

> 如果后续分享卡继续扩展（二维码、多种尺寸、模板），再考虑拆成独立 `@hh-jianpu/share-card` 包；第一版不新增包，避免构建链变复杂。

### 4.2 Web 组件

新增：

```text
apps/web/src/components/ShareCard/
  ShareCardButton.tsx      # 顶栏入口
  ShareCardModal.tsx       # 预览 + 尺寸切换 + 下载 / 复制 / 系统分享
  share-card-utils.ts      # 品牌、尺寸选项、文件名
  index.ts
```

`ShareCardModal` 状态：

```ts
type ShareCardStatus = 'generating' | 'ready' | 'error';
```

打开时生成一次；关闭时回收 `objectURL` / blob，避免内存泄漏。

### 4.3 共享 API

```ts
export type ShareCardFormat = 'portrait' | 'square' | 'story';

export interface ShareCardOptions {
  readonly name?: string;
  readonly brand?: string;
  readonly tagline?: string;
  readonly siteUrl?: string;
  readonly qrUrl?: string;
  readonly format?: ShareCardFormat;
}

export function createShareCardBlob(
  score: Score,
  options?: ShareCardOptions
): Promise<Blob>;

export function createShareCardDataUrl(
  score: Score,
  options?: ShareCardOptions
): Promise<string>;

export function createScoreExcerpt(score: Score): string;
```

Web 使用 `createShareCardBlob` 预览和下载；minitool 使用 `createShareCardDataUrl` 后交给小红书 `postNote`。

### 4.4 导出与分享

优先级：

1. **下载 PNG**：所有浏览器可用，最稳。
2. **系统分享**：`navigator.canShare({ files })` 为真时显示，调用 `navigator.share`。
3. **复制图片**：`navigator.clipboard.write` + `ClipboardItem` 可用时显示；失败自动回退到下载。

不依赖任何服务端接口。

### 4.5 渲染细节

- 生成前等待 `document.fonts.ready`，避免 canvas 用错字体。
- 使用 `canvas.toBlob('image/png')`，失败时提示重试。
- 高分屏可选 2x 输出；第一版先 1x，控制文件大小。
- 长标题自动缩小字号；超过两行时截断并加省略号。
- 双声部、歌词、6/8、反复记号都走现有 `MeasureView`，不单独写绘制逻辑。
- 二维码静态资源位于 `apps/web/public/share-card-qr.png`，编码 `https://hh-jianpu.jinyu.cool/`；域名变化时需要重新生成。

## 五、交互与文案

- 按钮：`分享`
- 弹窗标题：`分享这张练习卡`
- 预览 alt：`《小星星》的曲谱分享卡预览`
- 生成中：`正在生成分享卡…`
- 成功：`分享卡已生成`
- 下载成功：`已下载 PNG`
- 复制成功：`图片已复制，可以粘贴到聊天窗口`
- 不支持：`当前浏览器不支持复制图片，请下载后发送`
- 失败：`生成失败，请重试` + `重试` 按钮

## 六、埋点与指标

> 当前暂缓接入埋点；以下保留为后续方案。

建议事件：

```text
share_card_open
share_card_generated
share_card_generate_failed
share_card_download
share_card_copy
share_card_native_share
```

指标：

- 分享按钮点击率（打开分享卡 / 打开曲谱）；
- 生成成功率；
- 下载 / 复制 / 系统分享占比；
- 分享卡带来的回访（页脚 URL 带 `utm_source=share_card`）。

不记录曲谱正文、用户身份或设备指纹。

## 七、测试

单元测试：

- 正常单声部曲谱生成成功；
- 双声部曲谱只取第一组上下行；
- 长标题不溢出；
- 没有歌词、没有音符、解析失败时走对应分支；
- 输出尺寸符合 3:4 / 1:1 / 9:16。

交互测试：

- 解析错误时分享按钮禁用；
- 生成中不能重复点击；
- 下载调用一次；
- 剪贴板不支持时回退下载；
- 关闭弹窗后 objectURL 被回收。

## 八、实施顺序

### Phase 1 · 最小可用（已完成）

1. 抽出共享分享卡实现，minitool 回归不变。
2. Web 顶栏加「分享」。
3. 弹窗预览 + 下载 PNG + 系统分享。
4. 埋点暂缓。

### Phase 2 · 体验增强（已完成）

1. 复制图片。
2. 静态二维码 / 短网址。
3. 1:1 方图、9:16 故事图。
4. 「我的谱谱」单曲分享。

### Phase 3 · 传播闭环

1. 分享落地页 / 真正的在线曲谱链接（需要服务端，单独评估）。
2. 分享来源统计。

## 九、不做的事

- 不做在线曲谱托管；
- 不做账号体系；
- 不做图片上传；
- 不把本地曲谱 ID 放进分享卡；
- 不为分享卡单独写一套谱面渲染。
