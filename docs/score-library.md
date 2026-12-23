# 维护公共曲谱库

所有公共曲谱统一放在 `packages/score-library/resources/scores/`。示例曲谱、竹笛入门及后续分类共用 JSONC 格式、加载逻辑和页面组件，不再维护单独的 TypeScript 曲谱列表。

```text
packages/score-library/resources/scores/
├── examples/
│   ├── category.jsonc
│   ├── 001-duetDemo.jsonc
│   ├── 002-twinkle.jsonc
│   ├── 012-two-tigers.jsonc
│   ├── 014-jasmine.jsonc
│   ├── 015-mary-lamb.jsonc
│   ├── 016-jingle-bells.jsonc
│   └── ...
└── bamboo/
    ├── category.jsonc
    └── 001-practice-1.jsonc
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

示例分类除语法示例外，也包含可确认公版的儿歌与童谣，方便直接从「我的谱子 → 示例曲谱」选择：

- 小星星（法国民歌 / Jane Taylor，公版）
- 两只老虎（法国民歌《Frère Jacques》，传统中文词）
- 生日快乐（Mildred J. Hill / Patty Hill，公版）
- 茉莉花（江苏民歌）
- 玛丽有只小羊羔（Lowell Mason / Sarah Josepha Hale，公版）
- 铃儿响叮当（James Lord Pierpont，公版）
- 欢乐颂（Schiller / Beethoven，公版）

儿歌已并入示例曲谱，不保留单独的 `nursery` 分类。`attribution` 记录词曲作者与来源。`虫儿飞`、`数鸭子`、`兰花草`、`小兔子乖乖`、`小白船`、`蜗牛与黄鹂鸟` 等版权状态未完全确认的曲目不要直接加入；如需新增，先核对词曲作者、发表年份和保护期，再补充到本清单。所有曲目须通过 `pnpm build:shared` 的解析与播放校验。

## 导入

首页「导入曲谱」接受 `.json` 和 `.jsonc`，支持本目录的单首 `id / name / source` 结构、旧版 `id / title / source` 存储文件以及本工具的版本化备份。`source` 支持字符串或逐行数组；单首文件缺少 ID 和时间戳时自动补齐。重复导入相同 ID、标题和谱文会跳过；同 ID 内容不同时保留原曲谱并新增导入副本。

选择本地文件夹后，曲谱会以带注释的 `.jsonc` 单首文件同步到“曲谱”子目录，使用公共曲谱相同的 `id / name / source` 结构，额外保留创建与更新时间，可直接重新导入或放入公共曲谱分类目录。「我的谱子」列表不提供下载全部曲谱的按钮；旧版备份包仍可导入，但不能作为分类中的单首资源文件。
