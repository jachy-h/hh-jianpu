# Blender 台阶飞岛生成器

为 `/labs/beat-visualizer-3d/` 生成带台阶的低多边形飞岛。每个模型都是**一个连续的岛**：一套外轮廓、一个岩石岛体、一圈草皮边缘；台阶是在岛体内部切出来的台地，不是多个小岛拼起来。

## 造型规则

- 平面外轮廓：9 边形低多边形，半径约 `1.42 × 1.5`，带确定性抖动。
- 顶面：外圈留一圈窄草沿（`rim`），内部按 1–3 条近似平行的分割线切成 2–4 级台地。
- 每个台地是一个完整高度的平面，台地与台地之间是垂直台阶面。
- 台阶面：顶部约 `0.13` 的草皮边，下面是泥土色立面；最外层岛体仍是灰石色。
- 岛体：从外轮廓向下收成多圈不规则岩石，最后收成一个尖底。
- 全模型使用低多边形平直着色，配色取自 `scene3d/palette.ts`（草 `#9fbd7b`、石 `#b7b1a3`、土 `#b79b76`）。

## 用法

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P scripts/blender/stepped_island.py -- \
  --profile 0,0.62,1.24 \
  --seed 7 \
  --name island_3steps_ascending_v1 \
  --render
```

只导出模型、不渲染：

```bash
/Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup \
  -P scripts/blender/stepped_island.py -- \
  --profile low-high-low --seed 11
```

| 参数 | 说明 |
|------|------|
| `--profile` | 每级台阶相对草沿的高度，从近景/第一音到远景/最后一音。支持 `0,0.62,1.24` 或 `low-high-higher`、`low-high-low`。 |
| `--count` | 强制台阶数（1–4），会截断或补齐 `--profile`。 |
| `--seed` | 决定外轮廓、分割线、岩石抖动的确定性种子。 |
| `--step-angle` | 台地轴绕 Z 轴旋转的角度（度）。`0` 是从近到远的台阶；`45` 会把台阶斜过来，适合从固定 3/4 视角看 `低-高-低` 这种两侧低、中间高的剖面。 |
| `--name` | 输出文件名；默认由级数和 profile 生成。 |
| `--out` | 输出目录；默认 `artifacts/island-blender/<name>/`。 |
| `--render` | 渲染预览图。 |
| `--no-preview-props` | 预览时不放球、树、花（GLB 始终只包含岛本身）。 |

高度词表：`low=0`、`mid=0.34`、`high=0.62`、`higher=1.24`、`top=1.55`。

## 输出

每个模型输出到同一个目录：

```
<name>.glb     只含 SteppedIsland 一个节点；原点在草沿所在平面 (y=0)
<name>.blend   可编辑场景，含预览用球、树、花、相机和灯光
<name>.png     1440×1080 预览渲染
<name>.json    台阶高度、落点、包围盒和统计信息
```

坐标约定（与 Three.js 场景一致）：

- glTF 的 `+Y` 向上，草沿顶面在 `y = 0`。
- glTF 的 `-Z` 是前进方向（球从一个岛跳向下一个岛的方向）。
- `json.pads` 给出每一级台地中心的落点 `{ note, height, x, z }`，可以直接用来对齐球的落点。
- `json.stepAngle` 记录台地轴旋转角度；`0` 表示近 → 远推进，非零值表示台地序列是斜向的。
- 岛体最深约 `y = -1.95`；最高一级的位置由 profile 决定。

## 批量生成

```bash
./scripts/blender/build_variants.sh
```

脚本默认使用 `/Applications/Blender.app/Contents/MacOS/Blender`，也可以用 `BLENDER=/path/to/blender ./scripts/blender/build_variants.sh` 覆盖。每个变体都会重新生成 `.blend / .glb / .json / .png`。

当前批次（`artifacts/island-blender/batch-overview.png` 是 9 个台阶变体的总览；平岛单独生成）：

| 类型 | 名称 | profile | 说明 |
|------|------|---------|------|
| 一级 | `island_1step_flat` | `0` | 平岛，单音符拍使用 |
| 二级 | `island_2steps_low_mid` | `0 / 0.45` | 低-中 |
| 二级 | `island_2steps_low_high` | `0 / 0.75` | 低-高 |
| 二级 | `island_2steps_low_tall` | `0 / 1.15` | 低-高台 |
| 三级 | `island_3steps_ascending_v1` | `0 / 0.62 / 1.24` | 低-高-更高，基准样张 |
| 三级 | `island_3steps_gentle_ascent` | `0 / 0.45 / 0.90` | 低-中-高，较平缓 |
| 三级 | `island_3steps_saddle` | `0 / 0.55 / 0` | 低-高-低；固定 3/4 视角下第三级会被中间高台挡住大半 |
| 四级 | `island_4steps_ascending` | `0 / .35 / .70 / 1.05` | 逐级升高 |
| 四级 | `island_4steps_zigzag` | `0 / .70 / .35 / .90` | 起-伏-起 |
| 四级 | `island_4steps_up_down` | `0 / .50 / .85 / .55` | 升-再升-降 |

每个模型都满足：

- 单节点、单网格、3 个材质（草 / 石 / 土）。
- 平直着色、背面剔除可用。
- 预览里的球、树、花只是效果参考，不进入 GLB。

接入页面的是 `island_1step_flat`（单音符平岛）+ 上表中的 `low_high` / `ascending_v1` / `saddle` / `4steps_ascending` 五个模型；其余变体保留在 `artifacts/` 供后续替换。

## 已接入页面的契约

- **模型资源**：上述 5 个模型复制到 `apps/web/src/features/beat-visualizer-lab/scene3d/models/`，由 `islandModelData.ts` 读取 manifest、`islandModels.ts` 用 `GLTFLoader` 加载。
- **球的世界 Z**：`sampleBallPose` 直接用 manifest 的归一化落点得到 `-拍号 × 拍距 + 台地落点.z`；岛固定在世界里，球沿 Z 前进，相机跟随。
- **模型选择**：`resolveIslandModel` 按拍内音符数选择；三级每三拍在 `threeAscending` 与 `threeSaddle` 之间轮换。
- **运行时缩放**：`islandModelData.ts` 对模型按 X/Z 放大（三级 1.35、四级 1.55，Y 1.05），并同步缩放落点、偏移和包围半径；GLB 保持原尺寸。
- **拍距**：每拍仍按基础间距排开，全部台地收在同一座岛内。
- **装饰**：`createSteppedDecorLayout` 只把树、花、石块放在最低一级/草沿附近；平岛沿用随机整面布局。
- **重拍染色**：每个平台槽位克隆 3 个 Lambert 材质（草 / 石 / 土），按重拍换暖色。
- **新增模型**：生成 GLB 和 JSON → 复制到 `models/` → 在 `islandModelData.ts` 增加定义和 `?url` 导入 → 在 `resolveIslandModel` 里选择。
