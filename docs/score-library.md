# 维护公共曲谱库

所有公共曲谱统一放在 `packages/score-library/resources/scores/`。示例曲谱及后续分类共用 JSONC 格式、加载逻辑和页面组件，不再维护单独的 TypeScript 曲谱列表。

> 示例曲谱支持线上配置：Web 主站与 M 站启动时读取 Supabase 公开 RPC `get_public_example_scores()`（后台 `../hh-jinapu-backend` 维护），成功且非空时替换「示例曲谱」分类，读取失败/为空时回退本目录内置 JSONC。调整示例曲目时需同时更新本目录和线上 `example_scores`（迁移 `20270105000000_sync_example_scores_syntax_demo.sql` 已同步为 1 首《常用语法示例》+ 1 首《上下双声部》+ 经典曲目，共 12 首）。静态 `/scores/` 公开页面仍在构建时按本目录与 `SCORE_CATALOG` 生成。

```text
packages/score-library/resources/scores/
└── examples/
    ├── category.jsonc
    ├── 001-duetDemo.jsonc
    ├── 002-twinkle.jsonc
    ├── 003-happyBirthday.jsonc
    ├── 004-odeToJoy.jsonc
    ├── 005-syntaxDemo.jsonc
    ├── 012-two-tigers.jsonc
    ├── 014-jasmine.jsonc
    ├── 015-mary-lamb.jsonc
    ├── 016-jingle-bells.jsonc
    └── ...
```

## 新增曲谱

在对应分类目录中新增一个 `.jsonc` 文件即可，不需要注册到代码中。建议用 `001-xxx.jsonc`、`002-xxx.jsonc` 命名；同分类内按文件名自然排序。

```jsonc
{
  // 分类内唯一，改标题或文件名时保留。
  "id": "practice-2",
  "name": "练习(2)",
  // 可选，填写实际来源；无来源说明时可省略。
  "attribution": "来源说明",
  "source": [
    "---",
    "标题：练习(2)",
    "调号：C",
    "拍号：4/4",
    "速度：80",
    "---",
    "",
    "Q 1 - - - | 2 - - - ||",
  ],
}
```

`id`、`name`、`source` 必填，`attribution` 可选。`source` 每个字符串对应简谱的一行，自动以换行连接；也支持带 `\n` 的单个字符串。JSONC 支持 `//`、`/* */` 注释和尾随逗号。

## 新增或开放分类

1. 在 `packages/score-library/resources/scores/` 下新建一级目录，例如 `flute/`。
2. 添加 `category.jsonc`，再放入曲谱文件。

```jsonc
{
  "id": "flute",
  "name": "长笛练习",
  "order": 30,
  "enabled": true,
}
```

分类配置四个字段均必填。`id` 全库唯一；`name` 为首页标签名称；`order` 越小越靠前，同序号按分类 ID 排序；`enabled: false` 隐藏分类并禁止通过公共加载入口打开，资源仍会打包到客户端，因此不能用于保密或访问控制。空分类显示待补充提示。

分类标签和曲谱列表自动生成，无需修改页面、Store 或类型枚举。曲谱归属由目录决定，不在曲谱里重复填写分类；分类 ID 与曲谱 ID 共同定位资源，不同分类可使用相同曲谱 ID。

只扫描一级分类目录及其直属 `.jsonc` 文件。分类目录必须包含 `category.jsonc`，该文件名保留给分类配置。

## 加载与校验

`@hh-jianpu/score-library` 在构建时统一扫描、解析 JSONC、校验和排序，生成静态 ESM 数据并提供查询；Web 的 `services/scoreLibrary.ts` 仅作公共导出的门面。H5 从同一个包读取资源，仅提供播放入口。页面通过 Store 的 `loadLibraryScore(categoryId, scoreId)` 加载，再复用公共模板保存隔离流程：先保存旧稿，打开公共曲谱，首次编辑创建个人副本。

首次启动优先打开示例分类中的 `twinkle`（小星星）；移除或隐藏该资源后回退到首个已开放曲目，没有可用曲目时使用空谱。

通过根目录 `pnpm dev` 或 `pnpm dev:minitool` 开发时，资源变化会触发共享包重建与页面更新；已部署的网站需要重新构建和部署。先运行 `pnpm build:shared` 校验所有启用资源的解析与播放事件，再运行 `pnpm test` 检查分类与曲谱行为，配置错误与重复 ID 会指出文件名；`pnpm build:web` 验证打包。打开新增曲目检查谱面、播放及移调。

示例分类包含 1 首单声部《常用语法示例》（合并八度、时值、连线、装饰音、反复与变拍号等常用写法）、1 首《上下双声部》示例，以及可确认公版的儿歌与童谣和已内置的经典曲目，方便直接从「我的谱子 → 示例曲谱」选择：

- 常用语法示例（哈哈简谱示例，应用原创）
- 上下双声部（哈哈简谱示例，应用原创）
- 小星星（法国民歌 / Jane Taylor，公版）
- 两只老虎（法国民歌《Frère Jacques》，传统中文词）
- 生日快乐（Mildred J. Hill / Patty Hill，公版）
- 茉莉花（江苏民歌）
- 玛丽有只小羊羔（Lowell Mason / Sarah Josepha Hale，公版）
- 铃儿响叮当（James Lord Pierpont，公版）
- 欢乐颂（Schiller / Beethoven，公版）

儿歌已并入示例曲谱，不保留单独的 `nursery` 分类。`attribution` 记录词曲作者与来源。`虫儿飞`、`数鸭子`、`兰花草`、`小兔子乖乖`、`小白船`、`蜗牛与黄鹂鸟` 等版权状态未完全确认的曲目不要直接加入；如需新增，先核对词曲作者、发表年份和保护期，再补充到本清单。所有曲目须通过 `pnpm build:shared` 的解析与播放校验。

## 公共曲谱静态页面

可公开展示的内置曲谱会在构建时生成独立静态页面，不进入个人曲谱、备份、练习记录或社区数据：

- 目录：`/scores/`
- 分类：`/scores/category/{slug}/`
- 主题：`/scores/topic/{slug}/`（儿歌启蒙、口琴入门、竹笛入门、写法示例）
- 单曲：`/scores/{slug}/`，包含 SVG 谱面、可选择的数字简谱源码文本、调号/拍号/速度、来源核对、难度依据、适用乐器、具体小节练习建议、相关曲目、相关教室和 `/score/library/...` 编辑器直达链接。

实现集中在 `apps/web/src/scores/`：

| 文件 | 职责 |
|---|---|
| `catalog.ts` | 独立收录清单、稳定 URL 短名、主题定义、来源核对与校验 |
| `ScorePages.tsx` / `ScorePreview.tsx` | 目录、分类、主题、单曲页面与静态 SVG 谱面组件 |
| `render.tsx` | 页面元信息、canonical、Open Graph/Twitter、JSON-LD、站点地图与分享预览 HTML |
| `scores.css` | 独立加载并限定在 `body.score-body` 内的页面样式 |
| `scripts/generate-scores.mjs` | 生产构建时输出 `dist/scores/.../index.html` 与 `dist/sitemap.xml` |
| `scripts/generate-score-og.mjs` | 用无头 Chrome 生成 1200×630 单曲分享预览图 |

收录规则：

1. 只有出现在 `SCORE_CATALOG` 且 `categoryId` + `scoreId` 能在已开放分类中定位的内置谱源才会生成页面。未核实版权或来源的曲目暂不公开；目前 `圣诞快乐劳伦斯先生`、`沧海一声笑`、`爱尔兰画眉` 暂缓收录；原竹笛分类的 `练习(1)`–`练习(5)` 已移入用户的「我的谱子」，不再作为公共分类曲目公开收录。
2. `slug` 是稳定网址的一部分，标题或谱源调整时保持不变；`scoreKey` 与曲谱 ID 共同定位原谱。重复 slug、失效引用、解析错误和未知主题会在构建或测试时报告；空分类与空主题不生成页面。
3. 来源与署名逐首记录在清单的 `credit` 中，无法核实的信息留空，不改动原谱在现有页面的显示。小星星的谱源署名为与本文档一致，已将“作曲：莫扎特”校正为“作曲：法国民歌”，并补充公版署名。
4. 单个曲目的主题归属与首页标签独立；新增收录时补充 `summary`、`keywords`、`difficulty` / `difficultyReason`、`instruments`、`practiceTips`、`topics` 和来源核对结果。
5. 新增单曲后运行 `node --import tsx apps/web/scripts/generate-score-og.mjs` 更新 `apps/web/public/scores/og/{slug}.png`；`apps/web/public/sitemap.xml` 由同一份页面清单生成，需与 `renderSiteSitemapXml()` 输出保持一致（回归会检查）。
6. 现有页面不新增指向 `/scores/` 的入口；静态页只单向链接到首页、编辑器与简谱教室。v0.38.1 起主应用使用真实路径，静态页指向 `/score`、`/help` 等真实地址，不再使用 `/#/...`。原有首页标签和编辑器行为不变。

## 导入

首页「导入曲谱」接受 `.json` 和 `.jsonc`，支持本目录的单首 `id / name / source` 结构、旧版 `id / title / source` 存储文件以及本工具的版本化备份。`source` 支持字符串或逐行数组；单首文件缺少 ID 和时间戳时自动补齐。重复导入相同 ID、标题和谱文会跳过；同 ID 内容不同时保留原曲谱并新增导入副本。

选择本地文件夹后，曲谱会以带注释的 `.jsonc` 单首文件同步到“曲谱”子目录，使用公共曲谱相同的 `id / name / source` 结构，额外保留创建与更新时间，可直接重新导入或放入公共曲谱分类目录。「我的谱子」列表不提供下载全部曲谱的按钮；旧版备份包仍可导入，但不能作为分类中的单首资源文件。
