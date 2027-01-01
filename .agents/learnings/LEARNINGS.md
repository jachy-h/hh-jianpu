# Learnings — 经验记录

> 记录 Agent 和用户在开发过程中产生的修正、知识盲区和最佳实践。
> 格式规范见 `.agents/skills/self-improvement/SKILL.md`。

---

<!-- 在此下方追加经验条目 -->

## [LRN-20261230-001] M 站独立模块入口与真实能力复用

**状态**: resolved

- M 站在 `apps/web` 内使用独立 `m/index.html` 与 `src/m/**`，通过 `WebModuleId = 'app' | 'labs' | 'm'`、Vite 多入口和 `404.html` 的 `__hh_fallback` 接入 `/m/*`；这样能直接复用 Web 的 Tone 播放适配器、本地曲谱服务、音高与 OMR，而不触发跨应用导入限制。
- 原型语法不能原样交给 core：`L` 歌词行要写 `C`，八分音符用 `3/` 而非 `_`。应把内置示例纳入 `parse(source)` 零诊断回归测试，避免“示例可看但不可播放”。
- `TimeScoreView` 显示唱名必须显式传 `layoutMode="time"`；仅传 `annotations.solfege` 不会绘制。
- M 站未选循环时从任意小节起播，可用单声部后段切片交给 core `Player`，把回调音符索引加上原谱偏移映射回 `ScoreView`；播完复位 UI 时，用标志跳过下一次进度写入，避免把完成进度覆盖回第 1 小节。
- 运行 Vite dev 期间不要同时执行会清理 `packages/*/dist` 的 `build:shared` / 完整构建，否则会触发 HMR 重载和短暂的预转换失败。浏览器验收完成、停掉 dev 后再跑最终构建。无头 Chrome 的 390px 布局需用 CDP 设备模拟；循环播放时截图可能卡住无头页面，改用 DOM 状态检查并在暂停后截图。

### 元数据
- 来源: user_request
- 关联文件: apps/web/m/index.html, apps/web/src/m/MApp.tsx, apps/web/src/m/pages/ScorePage.tsx, apps/web/src/m/config.ts, apps/web/vite.config.ts, apps/web/scripts/generate-app-shells.mjs
- 标签: m-site, vite-mpa, score-view, tone-player, browser-validation

---

## [LRN-20261225-001] 乐器定调与麦克风跟练的实现要点

**状态**: resolved

- 单靠麦克风无法把乐器本身偏差与吹奏偏差分开；定调只测合并整体偏差与稳定度。用多个参考音的相对音程联合拟合调与偏移，残差过大时只让用户重吹问题步骤，比逐音各自判定更稳。
- 定调自动进入下一步时，上一步仍按着的音会被误当作下一步采样；采集完成后需要一道闸门：只有松开（出现无音高帧）或音高明显改变后，才为下一步累计稳定窗。
- 跟练按音序而不是时间推进：从 `scheduleNotes` 取发声音符（展开反复、跳过休止/延长线/倚音、只取上声部），用连续稳定帧提取起音；同音反复靠断开间隙或能量下探再恢复，区分不了时提供手动跳过。
- 漏音前瞻需要连续两个未来音确认；单个巧合音只记候选，不跳。错音不自动后退；手动重来/上一音/跳过时要清候选。
- 跟练中点击手动控制时麦克风可能仍在采集：把检测器的 `activeMidi` 设为当前正吹的音，避免未重新起音就被新目标再次命中。
- 高频实时音高不要放进整页 state；用 `useSyncExternalStore` 局部读数，只有目标/进度变化才更新 `ScoreView`。
- 定调模式不要复用会显示预设调/简谱定调的指法图外壳；只给相对指法与相对简谱音级，不显示、不读取页面的「选择调」。无固定调的口哨不应硬套调性推断，定调改为音域覆盖测试，复用跟练的稳定起音提取，对去重后的音高汇总最低–最高范围与缺失半音。

### 元数据
- 来源: user_request
- 关联文件: apps/web/src/utils/instrumentCalibration.ts, apps/web/src/utils/instrumentScoreFollow.ts, apps/web/src/components/InstrumentFollow/usePitchMicrophone.ts, apps/web/src/components/InstrumentFollow/InstrumentCalibration.tsx, apps/web/src/components/InstrumentFollow/InstrumentScoreFollow.tsx
- 标签: instrument-follow, calibration, score-following, microphone


## [LRN-20261223-002] 主应用迁移真实路径与 GitHub Pages 静态壳

**状态**: resolved

- 从 HashRouter 切到 BrowserRouter 时，旧链接兼容必须在 `main.tsx` 渲染前用 `history.replaceState` 改写 `location.hash`，且只处理根路径上的 `#/`，否则 `/classroom/#quiz-...` 这类静态页页内锚点会被误判成路由。
- GitHub Pages 没有服务端 rewrite：为已知顶层路由和曲库直达路径生成带路由元信息的 `index.html` 静态壳，返回 200；动态个人/社区链接用复制主应用壳的 `404.html` 加 `noindex` 回退，URL 保持原样。
- 静态壳从构建后的 `dist/index.html` 复制并只改 head，保留 Vite 资源、分析脚本和版本 meta；不要在构建脚本里自行拼脚本标签，否则容易漏掉版本或统计注入。
- React Router 的 `matchRoutes` 同时匹配无/有尾斜杠路径，路径生成函数继续使用无尾斜杠；canonical 和 RouteMetadata 用统一 normalize 后的路径，避免静态页与主应用地址形式不一致。
- 浏览器回归可用同源 iframe 读取 `contentWindow.location` 验证旧 Hash 改写与首页点击后的最终网址；不要只看 DOM 文本。

### 元数据
- 来源: user_request
- 关联文件: apps/web/src/services/legacyHashRoute.ts, apps/web/src/appRoutes.ts, apps/web/src/routeShells.ts, apps/web/scripts/generate-app-shells.mjs, apps/web/src/App.tsx
- 标签: browser-router, github-pages, spa-fallback, legacy-redirect, canonical

## [LRN-20261223-001] 公共曲谱静态页复用 score-view 的 SSR 入口

**状态**: resolved

- `@hh-jianpu/score-view` 主入口会经 `ScoreView.js` 带入 `import './style.css'`，Node/Vite SSR 直接导入会因 `.css` 失败；新增 `./excerpt` 子路径只导出 `ScoreExcerpt`（不引入 CSS），服务端静态生成和 OG 预览共用它。页面样式单独由静态页 CSS 导入 `colors.css`。
- 公共静态页的 Vite 构建入口不能把 `.css` 直接作为 `rollupOptions.input` 并设置 `cssCodeSplit: false`（Vite 5 报错）；直接以 CSS 为 input、保留默认 CSS 拆分配置即可输出 `dist/score-assets/scores.css`。
- 开发服务器 `transformIndexHtml` 会给 HTML 注入 Vite client 脚本，生产静态页不注入；因此“无 JS 访问”的回归应检查生产 HTML 无模块脚本，开发环境视觉检查可用 `sandbox="allow-same-origin"` 的 iframe 关闭脚本。
- Chrome headless 在 macOS 的 `--window-size=390,844` 实际布局视口最小为 500px，截图会裁切右侧；390px 验收用 iframe 固定宽 390 或页面内 `scrollWidth` 核对。

### 元数据
- 来源: user_request
- 关联文件: packages/score-view/package.json, apps/web/vite.scores.config.ts, apps/web/src/scores/render.tsx, apps/web/scripts/generate-scores.mjs
- 标签: static-site, ssr, score-view, vite, og-image

## [LRN-20261213-001] 列表页黑猫的睡眠、朝向与跑步位移

**状态**: resolved

- `@jachy/black-cat` 的 `pointerTracking` 只在状态机的 `idle` / `sit` / `lie` 且未处于过渡时生效；给 `walk` / `run` 配眼部跟随不会报错，但也不会真正应用。默认跟随放在 `rest`（`sit`）最稳定。
- `play('run')` 从 `sit` 出发会先走 `stand-up`（660ms）再走 `run-start`（420ms），中间 `cat.state` 是 `idle`。若等 `state === 'run'` 才位移，会出现近 1 秒原地跑步；应在 `idle` 就开始移动（起身段仍按 `sit` 挡住，避免滑步）。
- 跑动目标至少取活动区 55%（下限 72px）才够跑完 `run-start` 前摇，短目标会在进入 `run` 前就到站。缩窗后目标被夹到当前位置时直接回坐姿，避免目标为空时反复 `run`。
- 鼠标空闲入睡用事件时间戳而不是 rAF 轮询；活动监听只在猫挂载且可见时注册。切回标签页要把时间戳重置，否则会立刻入睡。
- 静止姿态一律 `setFacing('left')`，只在朝目标向右走/跑时朝右；悬停不要按鼠标所在侧转身，否则会和「只能在走路时朝右」冲突。

### 元数据
- 来源: user_request
- 关联文件: apps/web/src/components/PagePet/PagePetLayer.tsx, apps/web/src/components/PagePet/pagePetMotion.ts, apps/web/src/components/PagePet/pagePetInteraction.ts
- 标签: page-pet, black-cat, idle-sleep, facing, run

## [LRN-20261212-001] 变拍号行内标记与双声部、节拍器的配合

**状态**: resolved

- 拍号标记选 `@3/4@` 而不是 `#3/4#`：`#` 已是升号前缀，`#3/4#5` 仍是合法音符序列，需要额外边界判断；`@` 没有其他含义，Tokenizer 只需匹配完整标记。
- 双声部里的行内标记要跟随所在声部，不能无条件复制到两个 stream；否则每条声部行的标记都会在另一声部末尾留下一个“没有小节”的悬挂标记。独立一行的标记才同时作用于两个声部。
- 每小节拍号统一用 `getMeasureTimeSignatures` 展开；校验、节拍器、预览行首提示都调用它，避免 `metadata.timeSignature` 和 `Measure.timeSignatureChange` 各自解释。
- 节拍器不能再用全局 `metadata.timeSignature.beats` 循环；应按播放顺序的小节生成拍点，`beatUnit = 4 / beatValue`，这样 3/4 ↔ 4/4 的重音会重置，6/8 也会回到八分音符间隔。
- 改错误信息时保留原有可匹配子串：`小节 N 时值不符` 后面再补 `（3/4）`，避免大量既有测试和外部提示失效。

### 元数据
- 来源: user_request
- 关联文件: packages/core/src/parser/parser.ts, packages/core/src/parser/tokenizer.ts, packages/core/src/player/metronome.ts, packages/core/src/music.ts
- 标签: time-signature, parser, duet, metronome, syntax-design

## [LRN-20261211-002] @jachy/black-cat 0.4.1 的朝向、视线与落地反馈

**状态**: resolved

- `0.4.1` 新增 `setFacing`、`pointerTracking`、`attach`；现有 `mountBlackCat` / `play` / `playAction` / `advance` 调用兼容。
- 朝向尽量用 `setFacing`，不要再对宿主做 `scaleX(-1)`：包内围绕 rig 锚点（脚底 `x=160`）镜像，宿主 CSS 原点要猜百分比，容易横跳。
- `pointerTracking` 的更新发生在 `advance()` 里，必须继续由页面唯一的 rAF 驱动；页面隐藏、减少动态、触屏（`pointer: fine` 为 false）时要 `setPointerTracking(false)`，否则窗口指针监听会空转。
- 包内 `dust` 效果的 `startPose` 是 `run`，只在跑步姿态绘制，落地（sit/jump）时不会出现。落地扬尘要自己用 `attach('ground', svgGroup)` 挂在脚底，再用 Web Animations 播短动画。
- `wave` 需要 `sit` 且时长 1500ms；`stretch` 需要 `stand` 且 1570ms；`heart` 等效果 1650ms 后自动结束。悬停抚摸在状态机落到 `sit` 前 `playAction('wave')` 会失败，应按 150ms 重试并设总上限。
- 自动化浏览器标签未聚焦时 rAF 和 Web Animations 都会被节流，`document.timeline.currentTime` 可能停住；验收前先 `tabs.focus`，必要时用截图强制出帧，不能据此判定动画没启动。

### 元数据
- 来源: user_request
- 关联文件: apps/web/src/components/PagePet/PagePetLayer.tsx, apps/web/src/components/PagePet/pagePetInteraction.ts, apps/web/src/components/PagePet/page-pet.css
- 标签: page-pet, black-cat, pointer-tracking, facing, web-animations

## [LRN-20261211-001] 列表页小黑猫迁到 @jachy/black-cat 的状态机注意点

**状态**: resolved

- 包只负责角色和动画；`mountBlackCat` 的自动播放要关掉，由页面唯一的 rAF 调 `advance(delta)`，这样能和移动、暂停、减少动态共用一套时钟。
- 悬停时只停位移和巡逻，不要跳过 `advance`，否则 `setExpression('curious')` 没有过渡时间、点击 `jump` 和唤醒也会被冻结。
- `play(state)` 的过渡需要时间，状态会暂时停在旧 state；安排下一个动作前要等 `cat.state` 落到 `sit`/`idle`，否则会出现趴着走路、跑着坐下。
- `stretch` 要求 `stand` 姿态，先 `play('idle')`；等不到时重试并设 3 秒上限，避免卡在伸懒腰。
- 包内画布 320×260、猫脚约 y=207，右侧留白很大；用 `translate(26%, 20.4%)` 对齐右下角，镜像原点取猫身中心（68.2%），否则左右翻转会横跳。（0.4.1 起改用包内 `setFacing`，这一段仅适用于 0.3.3）
- `focus: false` 打开的浏览器标签会被 rAF 节流到约 1fps，行为测试看起来像“猫不动”；需要真实速度时用聚焦的浏览器（chrome-devtools）或明确说明节流。
- 发布包是 0.x，精确锁 `0.3.3`；pnpm 的 `minimumReleaseAge` 对新包会要求 `minimumReleaseAgeExclude`，本次只放行这一条。
- 列表内容底部仅在 `≥640px` 时预留 `9rem + safe-area`，滚到底时最后一张卡片能停在宠物上方。
- 小屏手机（`<640px`）不要只靠 CSS 隐藏：让 React 提前返回 null、不挂载包、不启动 rAF，同时隐藏 Logo 尾巴；否则宠物还在后台空转。

### 元数据
- 来源: user_request
- 关联文件: apps/web/src/components/PagePet/PagePetLayer.tsx, apps/web/src/components/PagePet/page-pet.css, apps/web/src/components/PagePet/pagePetMotion.ts
- 标签: page-pet, black-cat, rAF, react, animation


## [LRN-20261210-001] 飞岛节拍器迁出：先处理共用地形算法和 PillSelect

**状态**: resolved

- 3D 页面本身自包含，但「起伏趋势」的 `BeatCurvesLabPage` / `presetCurves` 直接依赖 `scene3d/path.ts` 与 `types.ts`，2D 页 `BeatVisualizer2D` 依赖 `scene3d/PillSelect`。只搬 3D 会让哈哈简谱断链或留下两份噪声算法。
- 迁移决策：3D + 起伏趋势一起搬；`PillSelect` / `ForcedLandscapeContext` 上移到二维目录；`MusicSymbol` 复制并保留 Bravura OFL 许可证。
- 小工具继续使用同一个已发布应用，保留 `lab3d-practice-total-v1`、`lab3d-practice-days-v1`、`lab3d-diy-sounds-v1` 和排行榜 1/2 号榜；ZIP 改名不影响平台身份。
- 迁移时发现 `docs/v0.11.0-plan.md` 正被并行识谱方案使用，迁移文档改用独立文件名，避免覆盖其他会话的产物。
- 新项目验证：typecheck、11 个测试文件 / 92 用例、独立 build、minitool build、audit 0/0、ZIP 591,348 bytes。

### 元数据
- 来源: user_request
- 关联文件: /Users/jachy/work/open-source/feidao-metronome, apps/web/src/features/beat-visualizer-lab/, docs/feidao-metronome-migration-plan.md
- 标签: migration, lab3d, minitool, monorepo

## [LRN-20261207-004] 移动端禁止页面横向滚动与底栏收纳

**状态**: resolved

- 页面层在 `html, body` 设置 `max-width:100%` + `overflow-x:clip`（旧内核回退 `hidden`），并给主滚动区补 `overflow-x-hidden`；曲谱时值排版内部仍允许横向浏览，由 `score-view` 自己的 `overflow:auto` 承担。
- `flex` 布局里必须同时给容器 `min-w-0`、给右侧操作组 `shrink-0`，否则 Logo、副标题或按钮会把页面撑宽。编辑器顶栏在移动端把副标题/保存状态单独放第二行；390/320px 均验证 `scrollWidth === innerWidth`。
- 播放底栏移动端不把音色、延迟、字号、排版、声部全部铺开，而是只保留录音/停止/播放/循环/设置，其余收进原生 dialog 设置面板；循环提示改为 `absolute bottom-full` 浮层，避免底栏因状态文字再次变高。
- 浮动节拍器在移动端默认收成 `120 BPM` 小按钮，点开后再显示完整面板并带收起按钮，避免遮挡曲谱和编辑器。
- 固定/绝对定位元素不一定计入 `scrollWidth`，检查时要同时扫 `getBoundingClientRect().left/right`；用本地静态服务验证 Vite 构建时务必硬刷新，否则 Web 更新提示未生效前浏览器仍运行旧 hash 资源。

## [LRN-20261207-001] 播放栏录音：静音只改 Web 适配器输出增益

**状态**: resolved

- “录音时只保留动画、不出声”不需要改动 core `Player` 契约：`apps/web/src/adapters/audio/synth.ts` 在 Tone 运行时创建时通过 `onOutputReady` 拿到混音 `Gain`，`setOutputMuted` 把增益设为 0/1 即可静音旋律与节拍器咔哒声，Transport 时间轴、高亮和节拍回调不受影响。
- 录音开始必须等 `playbackStatus` 变为 `playing` 再 `MediaRecorder.start()`：`playDelay` 预热、`loadScore()` 内部的 `stop()` 都会让状态短暂回到 `idle`，直接按 `idle` 收尾会误判。
- 先 `stop()` 再解除静音（手动结束录音时），否则收尾瞬间会漏出几十毫秒声音。
- `synth.test.ts` 里的 Tone mock 用同一个 `Voice` 类冒充 `Gain`/`WaveShaper`/`Synth`；给 mock 补 `gain = { value: 1 }`，并在真实代码里用 `state.gain?.gain` 判空，避免测试环境缺参数时抛未处理异常。

## [LRN-20261207-002] 录音跟随曲谱存储：曲谱/录音双目录 + 旧版根目录兼容

**状态**: resolved

- 用户所选目录 `path_a` 下固定为 `曲谱/`、`录音/` 与根目录 manifest。曲谱仍是 localStorage 为主、目录为镜像；录音是 IndexedDB 为主、目录为镜像，因此权限暂失或刷新后仍能试听。
- 旧版目录（曲谱直接放在根目录）继续被扫描；新写入统一进 `曲谱/`，同步时删除同 ID 的旧根副本。标题命名的旧文件保留，靠 manifest 墓碑防止删除后复活。
- 录音落盘为 `<clipId>.<ext>` + `<clipId>.json` 元数据，扩展名由 MIME 推导（webm/m4a/ogg）；列表不依赖浏览器解析音频时长，时长直接读元数据。
- 首次录音前用 `ensureRecordingStorage` 要求选择/授权目录；`pickStorageDirectory` 必须在用户手势中直接调用。存储引导弹窗用 `createPortal` 挂到 body——播放条带 transform，`fixed` 子元素会被困在条内。
- 删除曲谱时删除对应 `录音/<scoreId>/`；删除单条录音前先等待未完成的保存 Promise，避免 IndexedDB 写入赛后把片段“复活”。

## [LRN-20261207-003] 谱面音高叠加层：拍点映射到音符格 + 外部 store

**状态**: resolved

- 自然排版的横轴不是等时的，不能把录音时间直接映射成 x。做法是用 `createPlaybackOrder` 展开反复段，按每个音符/休止的时值累计拍点，再映射到该元素到下一个元素（或小节末）的横向格内比例。
- 录音采样同时保存 `t`（录音时间，用于试听逐步显示）和 `b`（`player.playbackBeat`，用于横向定位）。暂停时两者一起暂停，因此试听时间线与录音时间线仍对齐。
- 每秒 16 次左右的采样更新不能放进 EditorPage 的 React state：使用 `useSyncExternalStore` + 模块级 `pitchOverlay` store，只让 `ScoreView` 内部的叠加层重绘，避免整张谱反复渲染。
- 双声部按用户要求暂不支持：`ScoreView` 跳过叠加层，录音状态机也不启动音高采样。
- 实时检测用归一化自相关；麦克风流先两两平均降到约 22kHz，再做 60ms 一次的检测，兼顾低音窗口和主线程开销。纯函数 `detectPitchMidi` 用正弦/谐波测试。
- 录制过程中谱面不显示音高线；录制结束立即显示完整绿线+蓝线。试听时绿线始终显示，蓝线按播放进度逐步描出。录音前置的节拍器预备拍保持可听，正式播放/录制开始时才静音（`playDelay === 0` 时则一开始就静音，用 `warmupSeenRef` 避免把预备拍也静音）。
- MediaRecorder 生成的 webm 在 Chrome 里 `audio.duration` 可能是 `Infinity`；试听进度不能放在 `duration` 校验之后上报，否则蓝线永远停在起点。用 `requestAnimationFrame` 直接读 `currentTime` 推进，约 25fps 节流。
- 点击录音时先建议切到「时值排版」（横轴按拍长），确认后再开始；排版按钮直接显示当前模式名称。

## [LRN-20261207-004] Web 版本更新提示：同源 version.json + 查询参数强制刷新

**状态**: resolved

- GitHub Pages 的 `index.html` 与 hash 资源都带 `cache-control: max-age=600`；普通 `location.reload()` 在有效期内可能继续拿旧入口，必须换成带随机查询参数的地址才能让浏览器和 CDN 同时重新取。
- 版本检测用构建时生成的同源 `version.json`，不要用 GitHub API：GitHub 未登录限流、仓库内容不等于线上部署，且当前只有 tag 没有 release。
- `version.json` 自身也会被 CDN 缓存；请求要同时 `cache: 'no-store'`（浏览器）和 `?t=<时间戳>`（CDN 缓存键）。当前 Cloudflare 实测带查询参数为 `x-cache: MISS`。
- 当前页面自己的构建指纹写在 `index.html` 的 meta 里；比较用 `buildId`，没有时回退版本号。用“不相等”而不是 semver 大于，回滚部署同样需要提示。
- 刷新地址保留 hash 路由：`/?__v=<buildId>#/edit/xxx`；新页面确认 buildId 一致后再 `history.replaceState` 去掉 `__v`。
- 构建插件同时写 `dist/version.json` 和注入 meta，二者必须来自同一个模块级常量，避免版本号和指纹错位。

## [LRN-20261202-001] 分组括号在小节末的序列化顺序

**状态**: resolved

- 前奏 `[]` 和圆滑线 `()` 只在音符上存组号；写回源码时如果只在“下一个音符组号变化”时闭合括号，组正好结束在小节末音时会把右括号写到下一小节的小节线之后，得到 `[1 2 | ] 3`。
- 应在每个小节末尾检查后续是否还有同组音符，没有就先把括号补在小节线前，再输出小节线。
- 回归：`scoreToSource` 往返后音符的 `introGroup`/`slurGroup` 保持一致，覆盖见 `packages/core/src/__tests__/intro.test.ts`。

## [LRN-20261123-003] 无限路径循环边界与移动端下拉

**状态**: resolved

- 平台池按索引复用，槽位内容会在循环边界突然换平台；仅靠雾效不足以保证高 BPM 时远端不闪变。应按平台投影到屏幕后的视口边缘距离给材质透明度和装饰缩放做淡出，并在边缘叠加云雾 Sprite，让内容替换发生在完全不可见之后。
- 不能使用固定世界 Z 阈值：同一 Z 在不同 BPM、路径高度和视口比例下可能仍在画面内部，会造成“未到边缘就先透明”。应使用正交相机投影后的 NDC 边缘距离，并扣掉平台半径对应的 NDC 尺寸。
- 槽位不能每个节拍按 `floor(q) + slotIndex` 重排，否则旧内容可能在播放按钮上方等画面内部被替换。应让槽位保持自己的绝对拍号索引，只有平台完全离开视口（或进入相机后方的近平面）后才回收到 `maxIndex + 1`，并在停止/跳转时重新播种。
- 近端屏外缓冲会占用槽位；统一使用 16 个槽位可保证回收缓冲期间远端仍有足够平台铺到画面边缘。
- 球身后的平台不能做边缘淡出，否则会在播放按钮上方提前消失；索引小于当前拍的平台保持不透明，完全离开视口后才回收。
- 装饰云朵/浮岛使用屏幕横向坐标统一从右向左漂移，避免不同 Z 深度下世界速度不一致；离开屏幕左侧后重置到右侧。
- 云朵不能使用世界 Y 做上下浮动，否则相机会随地形升降，云在屏幕上仍会斜着走。应把云朵的屏幕 Y 固定，反解世界 Y，保持严格水平飞行。
- 当相机 lookAt 带有 Z 偏移时，正交相机的 up 向量可能含有 X 分量，屏幕 Y 同时依赖世界 X。反解世界 Y 必须包含 `(x - lookAtX) * up.x`，否则云朵虽然屏幕 X 在减小，仍会从右下斜向左上。
- 近端边界同样需要处理；旧内容在球后方离开画面后再复用槽位。
- 自定义下拉若渲染在带 `backdrop-filter` 的控制栏内部，`position: fixed` 会被该祖先裁剪；移动端应通过 `createPortal` 挂到 `document.body` 或原生全屏元素，并使用底部 Sheet 布局。
- 桌面端保留锚定弹出层，移动端使用高对比底部 Sheet，避免选项被控制栏遮挡。



## [LRN-20261123-002] 浮岛草地顶盖与石台顶盖共面

**状态**: resolved

- 平台由石台圆柱与草地圆柱叠加时，草地圆柱的顶面与石台顶面都落在组的 `y = 0`，两片顶盖共面，浏览时会持续出现绿色/石色闪替。
- 不能只靠调大 shadow bias 解决；把石台顶面压到草地顶面以下（约 0.07），并让草地底面半径略大于石台顶面，使石台顶盖完全藏在草地体积内。
- 背景浮岛同样让草地底缘外扩，避免石台顶盖与草地侧壁在边缘相交。
- 验证：静止帧与 500ms 间隔帧的草地顶面像素稳定；桌面/移动端控制台无错误。

## [LRN-20261123-001] 嵌入式浏览器的 AudioContext 可能保持 suspended

**状态**: resolved

- 三维节拍器最初只以 `AudioContext.currentTime` 驱动画面。自动化浏览器中音频上下文可能一直处于 `suspended`，导致画面显示“播放中”但拍位置不前进。
- 播放时先检查上下文状态：`running` 用音频时钟；否则先用 `performance.now()` 驱动视觉，等 `resume()` 成功后重新锚定拍位置并切换到音频时钟，再启动提前排程。
- 音频排程与画面仍共用同一个拍位置；切换时钟时以当前拍位置重新锚定，避免视觉跳变。页面后台时暂停并保存恢复意图。
- 验证位置：`apps/web/src/features/beat-visualizer-lab/scene3d/beatEngine.ts`；桌面与 390px 移动端实机截图确认小球持续跳跃，控制台无运行时错误。


## [LRN-20261028-005] 多段歌词与旧源码兼容

**状态**: resolved

- 旧语法的多条 `C` 行会合并为同一歌词序列，不能直接解释为多个段落。新增 `C2`–`C99` 表达独立歌词段，`C1` 等价于 `C`，声部标记放在段号之后，如 `C2[upper]`。
- 序列化每段歌词时，仅为内部无词音符补占位，不在最后一个有词音符之后补占位，避免往返解析将原本无歌词的小节改为占位歌词。
- 多段歌词布局需同时考虑最长分组的横向空间、每行高度、末行 SVG 高度和双声部之间的间隔。

验证位置：core multiline-lyrics / duet / notation-examples 回归；浏览器三段歌词与编辑区折叠展开验收。

## [LRN-20261028-004] 滚动方向与同一元素的连续过渡

**状态**: resolved

- 用户把触控板手指向上、帮助 01 → 06 的浏览方向定义为“向上滚动”，对应内容滚动容器 scrollTop 增大。不能直接按相反的视觉方向解释。
- 帮助键盘先贴顶，再随继续滚动右移；必须对同一个 DOM 元素做连续 translate 与等比例 scale，不能复制侧边键盘或改为方向触发的显示切换。
- 右侧宽度来自正文右边界到视口边缘的实际空白；正文宽度保持不变。移动端不横移，也不添加折叠浮动按钮。
- 验证要分别检查贴顶、过渡中、完全右移和回滚恢复，并确认页面始终只有一块键盘，移动端缩放比例保持为 1。

## [LRN-20261028-003] 居中播放栏的加载提示不能改变布局宽度

**状态**: resolved

- 钢琴加载时临时插入独立文字 flex 子项，令整组居中控件横移约 40px，完成后再移回，表现为播放栏闪动。
- 加载状态放进固定 40×40 的播放按钮内，与播放/暂停图标共用 20×20 区域；文字提示使用 sr-only 状态，不占据布局空间。
- 浏览器使用真实 PlayerBar 在 390/980/1280px iframe 内比较就绪、加载、完成三个状态，栏高和音色控件坐标均保持一致。

## [LRN-20261028-002] 音色替换必须满足同一拍点契约与持续音验收

**状态**: resolved

- 用户指出钢琴仍偏小、延长音不可闻；原先只检查短旋律 RMS，且使用一次性衰减采样，没有满足持续音要求。不能用“时值合并正确”代替实际音频验证。
- Instrument 契约改为独立 noteOn/noteOff 和发声 ID；Player 按 Transport 拍点安排结束，音源不预先把整段时值换算为秒。新增音色只实现适配器和资源，音乐调度共用。
- 教学钢琴须制作可循环持续段，分别校准各音区，再与原音色共用输出；仅统一加增益或只给钢琴限幅不能解决跨音区及长音的响度问题。
- Tone Transport 在 loopEnd tick 先回绕，边界释放要监听 loopEnd，避免尾音跨轮常驻。每轮使用新发声 ID。
- 离线时钟先完成事件调度再实际渲染，合成音 onsilence 中不能提前断开历史节点；音源要显式继承输出 context，离线完成后统一销毁。
- 验收须覆盖一拍/四拍可闻差异、长音中途变速、循环、暂停恢复、双声部静音和各音区，并用完整音频 LUFS 与实际试听补充 RMS。

验证位置：scripts/prepare-piano-samples.py、Web piano-samples 回归、core instruments/synth/scheduler-boundaries、开发页 tests/audio-validation.html。

## [LRN-20261028-001] 采样音源的未来释放与真实音频验收

**状态**: resolved

- Tone.js 15.1.22 的 Sampler 在 triggerRelease 安排未来停止后会立即清空该 MIDI 音高的活动 source 列表，因此 triggerAttackRelease 后的 releaseAll 不能可靠提前终止长音。
- 网页采样音源改用共享 ToneAudioBuffers + 独立 ToneBufferSource，保留每个 source 到真正结束；停止/静音将释放时间提前，避免同音重奏和双声部互相干扰。
- 时长转换及停止时钟使用音源自己的 context（Gain.toSeconds / Gain.now）。Tone.Offline 开始渲染后会恢复全局 context，回调里读取全局 Tone.now 会取到错误的时钟，导致离线验收错误地提前切音。
- 用真实浏览器 OfflineAudioContext 渲染验证发声和提前静音，再配合加载竞态、重试及声部路由单元测试，不能仅根据 mock 成功判定音频可用。

验证位置：core instruments/synth、Web store、docs/playback-instruments.md。

- 钢琴采样默认 -6 dB 与原三角波的同旋律 RMS 相差约 14 dB；音色增益应通过真实渲染校准，不能假定相同增益就有相同响度。Tone.Limiter 采用压缩器，短促峰值仍可能超过阈值；需要峰值约束时，应实际检查双声部叠加结果。

## [LRN-20261027-001] 换气符归属与源码分行

**状态**: resolved

- `|v` 或 `:|| v` 的线后换气归属上一小节，不能消耗 Parser 等待下一小节起点的状态；否则下一行首小节会沿用上一行行号，换行延后一小节。
- 默认预览按源码边界分行，只在内容实际宽度不足时追加拆行；小节最小宽度应由音符、歌词和字号计算，不能再用容器宽度除以固定小节数作为下限。单、双声部使用相同策略。
- 显式传入 `measuresPerLine` 的调用继续保留小节数上限；Web 不自动传入响应式 2/3/4 上限。

验证位置：core breath-barline/responsive-layout、Web score-library 的《练习(2)》实际资源回归；浏览器宽屏 5＋6 分行及手机预览验收。

## [LRN-20261026-002] 双声部时间轴与音符后缀消费

**状态**: resolved

- 双声部必须按各自旋律独立生成调度，再合并拍数时间轴；小节区间入口的持续音状态按声部保存，不能共用最近发声音符。
- 音符索引按声部连续分配，只负责稳定定位；跨声部的播放先后与结束时刻由拍数决定。高亮需一次交付全部活动声部，避免同拍回调相互覆盖。
- 上下行共享起拍点间距和整体换行；分别运行单行布局无法保证纵向节奏对齐。同音声部分开音源，静音或释放时才能互不干扰。
- 无空格 Beam 中，前一音符已经消费的八度后缀不能再次计为后一音符前缀。移调输出低八度逗号时暴露了该问题；Parser 现在记录前缀扫描边界。
- 双声部保存和备份继续保留原始源码；旧谱不隐式迁移。每声部歌词顺序绑定，后续旋律块歌词语义仍需独立设计。

验证位置：core duet/synth 回归、Web slur-segments/store 回归；浏览器联谱循环、静音和多音符高亮检查。

## [LRN-20261026-001] 保存与音乐边界回归

**状态**: resolved

- 恢复草稿必须记录源码更新时间，并与主库版本比较；目录恢复后刷新不能让旧草稿回写覆盖新版本。
- 主库与恢复状态分别写入时，主库成功后立即绑定曲谱 ID，第二次写入失败后的重试才能避免重复建谱。
- 目录迁移保留的旧标题文件也必须按内容 ID 检查删除墓碑；同一旧版本的冲突副本应去重。
- 同音 Slur 的延续事件只有高亮而不发声；选段裁掉前面的起音后，需要在入口重新建立发声事件。
- 预热 N 拍需要等待 N 个完整拍长；不能在最后一次拍点刚触发时就结束倒计时。

验证位置：Web store/myScores 回归、core synth/scheduler-boundaries 回归。

## [LRN-20260304-001] correction

**记录时间**: 2026-03-04T22:25:00+08:00  
**记录者**: copilot  
**优先级**: high  
**状态**: resolved  
**领域**: backend

### 摘要
`scoreToSource` 实现时忽略了 `hasSpaceBefore` 字段，导致移调后所有音符间距统一加空格，破坏连音线分组。

### 详情
**背景**：简谱中"两个八分音符之间无空格"表示它们的减时线要连在一起（beam group）。这个信息在 Parser 解析时存储于每个 `NoteElement` 的 `hasSpaceBefore` 字段。

**错误**：`scoreToSource`（AST → 源码）实现时，对每个音符 token 固定追加尾部空格（`formatNote(note) + ' '`），完全忽略了 `hasSpaceBefore` 字段，导致：
- 原本 `3/6,/`（无空格，连音线相连）→ 移调后变成 `5/ 1,/`（有空格，连音线断开）

**规则已在文档中记录**：`docs/user-guide/notation-syntax.md` § 12 (`### 12. 连音线（Beam）`) 明确说明：
> 无空格的相邻八分音符会自动用横线连接

**正确做法**：序列化时读取每个元素的 `hasSpaceBefore` 字段：
```typescript
const needSpace = (note as { hasSpaceBefore?: boolean }).hasSpaceBefore !== false;
measureStr += (needSpace ? ' ' : '') + token;
```

### 建议操作
- ✅ 已修复 `packages/core/src/parser/transpose.ts` 中 `scoreToSource` 的间距逻辑
- 📌 凡是 AST → 源码的序列化函数（roundtrip），都必须保留 `hasSpaceBefore` 信息

### 元数据
- 来源: user_feedback
- 关联文件: packages/core/src/parser/transpose.ts, packages/core/src/types/index.ts
- 标签: scoreToSource, hasSpaceBefore, beam, 连音线, 移调, roundtrip

---

## [LRN-20261125-001] insight

**记录时间**: 2026-11-25T08:45:00+08:00
**记录者**: opencode
**优先级**: high
**状态**: resolved
**领域**: build

### 摘要
三维微缩世界打包为小工具时，Vite lib 模式会强制内联字体，且 three r187 依赖 Chrome 61 尚未提供的运行时 API。

### 详情
**背景**：`labs/beat-visualizer-3d` 原产物使用 `type="module"`、外链 Google Fonts，并通过 `GLTFLoader.loadAsync` 读取 GLB，均不符合小工具容器约束。

**错误与坑**：
- Vite `build.lib` 下 `shouldInline` 恒为 true，`assetsInlineLimit` 无效，Bravura 字体被塞成 324KB base64。
- three r187 的 `FileLoader` 构造时直接 `new AbortController()`，`WebGLRenderer` 还会用 `WeakRef` / `FinalizationRegistry`；Chrome 61 全部缺失，会直接崩溃。
- three 的 `FileLoader` / `ImageBitmapLoader` 残留 `fetch` 调用会被小工具静态审计判定为违规。

**正确做法**：
- 用普通 HTML 入口构建 + `rollupOptions.output.format: 'iife'`，再在 `transformIndexHtml` 中把脚本改成经典 `defer`，字体才会作为独立包内文件输出。
- GLB 用自定义 `?inline` 插件在构建期转 data URI，运行时 `GLTFLoader.parse`，避免网络请求。
- 在小工具入口最前面补 `AbortController` / `WeakRef` / `FinalizationRegistry` 最小实现；`fetch` 残留替换为显式离线失败。
- 打包脚本复用 `scripts/audit-minitool.mjs`，ZIP 回读后逐文件比对字节。

### 元数据
- 来源: user_request
- 关联文件: apps/web/vite.lab-3d-minitool.config.ts, apps/web/vite-plugin-glb-inline.ts, apps/web/labs/beat-visualizer-3d/legacyRuntime.ts
- 标签: minitool, three, chrome61, vite, gltf, csp

---

## [LRN-20261202-001] insight

**记录时间**: 2026-12-02T22:45:00+08:00
**记录者**: opencode
**优先级**: high
**状态**: resolved
**领域**: recognition

### 摘要
图片识谱把 `1/2/` 输出成 `1/ 2/`，不是训练模型的问题；空格来自本地 OMR 序列化时的 Beam 猜测。

### 详情
**背景**：识谱实验页的初稿由 `apps/web/server/recognition/local.mjs` 序列化。两个带减时线的相邻音符若被插入空格，Parser 会把它们分到不同 `beamGroup`，渲染成两条断开的减时线。

**原因**：`shareBeam` 在拿不到减时线几何时，按音符间距 `<= 中位宽 * 0.85` 猜测是否共梁。歌词谱的音符间距常常大于这个阈值，即使原图减时线连续，也会被拆开。低八度点模型只改八度，不生成源码空格。

**正确做法**：
- 优先使用 `recognition_input.py` 已算出的 `printed.beams` 判断共梁，只有几何缺失或为空时才退回间距猜测。
- 用 `omr:eval` 的 `beam` 分类做回归：本机 `虫儿飞` 样本由 24/38 提升到 35/38。
- 若以后训练端到端文本模型，训练标注也必须保留“共用减时线的音符之间不加空格”。

### 元数据
- 来源: user_feedback
- 关联文件: apps/web/server/recognition/local.mjs, experiments/jianpu-omr/recognition_input.py, apps/web/server/recognition/local.test.mjs
- 标签: omr, beam, 减时线, recognition, shareBeam

---

## [LRN-20261219-001] insight

**记录时间**: 2026-12-19T14:20:00+08:00
**记录者**: opencode
**优先级**: medium
**状态**: resolved
**领域**: web

### 摘要
社区练习记录上线依赖前置迁移；本地开发服务连接生产 Supabase 时会在迁移应用前显示加载失败，这是预期的非回退状态。

### 详情
**背景**：实现社区练习记录（原规划 v0.30.0）时，本地 `http://127.0.0.1:4000` 已连接线上项目 `aplmbczsugxfgjtczltv`，而原规划 v0.29.0 记录的 `20261220000001_community_feedback_revision.sql` 与本次新增的 `20261223000000_community_practice_calendar.sql` 尚未应用到线上。

**正确做法**：
- 部署顺序必须先确认 `community_practice_shares.enabled` 的前置迁移，再应用 `get_community_practice_calendar()` 迁移。
- 加载失败时前端只显示「社区练习记录加载失败」与重试，不回退个人热力图，可用此状态在未迁移环境验证降级。
- ESLint 的 `no-irregular-whitespace` 会拒绝模板字符串中的全角空格 U+3000，统一写成 `\u3000`。

### 元数据
- 来源: development
- 关联文件: supabase/migrations/20261223000000_community_practice_calendar.sql, apps/web/src/communityPracticeCalendarConfig.ts, docs/v0.27.0-progress.md
- 标签: community, practice-calendar, migration, eslint

---

## [LRN-20261219-002] error

**记录时间**: 2026-12-19T15:05:00+08:00
**记录者**: opencode
**优先级**: medium
**状态**: resolved
**领域**: supabase

### 摘要
在生产项目执行带聚合断言的 SQL 回滚测试时，固定日期（如 `utc_today - 10`）可能撞上真实用户数据，导致断言失败。

### 详情
**背景**：`supabase/tests/community_practice_calendar.sql` 原先固定用 `utc_today - 10` 插入测试账号数据，但生产库当天已有 1 个真实账号的练习记录，聚合结果多出 1 人/1 遍。

**正确做法**：
- 公开汇总测试在插入前动态挑选窗口内没有 `community_practice_daily` 行的日期，并通过 `set_config(..., true)` 传入后续测试块。
- 测试仍包在 `begin ... rollback` 中，执行后核对 profiles / daily 等计数确认无测试残留。
- 只读 `supabase db query --read-only` 使用的角色没有已 revoke public 的新 RPC 执行权限；验证 RPC 时改用 `--yes`（或测试脚本内 `set local role anon/authenticated`）。

### 元数据
- 来源: development
- 关联文件: supabase/tests/community_practice_calendar.sql, supabase/migrations/20261224000000_community_practice_calendar_min_one.sql
- 标签: supabase, sql-test, rpc, production, rollback

---

## [LRN-20261219-003] insight

**记录时间**: 2026-12-19T17:30:00+08:00
**记录者**: opencode
**优先级**: medium
**状态**: resolved
**领域**: supabase

### 摘要
社区曲谱 SQL 测试读取 `tags` / `source_hash` / `nickname` 必须查公开视图 `community_score_feed`，且账号测试中「公开视图隐藏昵称」的旧断言已过期。

### 详情
**背景**：重建 `publish_community_score` 迁移并在生产执行 `supabase/tests/community_scores.sql` / `community_accounts.sql` 回滚测试时，先后暴露两个问题。

**错误与坑**：
- `authenticated` 对 `community_scores` 底表只有 `id/title/source/version/updated_at` 的列级查询权限，直接 `select tags/source_hash` 会报 `42501 permission denied`；断言应读取 `community_score_feed`。
- `community_accounts.sql` 仍断言公开视图 `nickname is null`，但后续迁移已恢复昵称列，生产已有非空昵称；旧测试在本次改动前就已过期。
- 调用带默认参数的 SQL 函数时，第四个位置参数是 `expected_id uuid`，标签数组必须放在第六个参数或显式写 `null, null, array[...]`。

### 元数据
- 来源: development
- 关联文件: supabase/tests/community_scores.sql, supabase/tests/community_accounts.sql, supabase/migrations/20270101020000_community_score_immutable.sql
- 标签: supabase, sql-test, community-scores, permissions, rollback

---

## [LRN-20261222-001] Vite transformIndexHtml 的 attrs 会二次转义 JSON 属性

**状态**: resolved

- `transformIndexHtml` 返回的 tag `attrs` 由 Vite 的 `serializeAttrs` 逐项 `JSON.stringify(value)` 生成 HTML 属性。不要用 `attrs['data-cf-beacon'] = JSON.stringify({ token })` 传 JSON，否则双引号会变成 `\"`，浏览器解析属性值在第一个引号处截断，Cloudflare beacon 的 `JSON.parse` 失败并因缺 token 直接 return，导致 Web Analytics 恒为 0。
- 带引号的属性用原始 HTML 字符串注入（`transformIndexHtml(html)` 直接返回替换后的 HTML）；单引号包裹 JSON 属性值即可，并用单测校验 `data-cf-beacon` 能被 `JSON.parse`。
- 统计脚本只在 `command === 'build'` 时注入，避免本地 Vite dev 访问污染线上统计（GoatCounter 自带 localhost 过滤，Cloudflare beacon 没有）。

### 元数据
- 来源: user_request
- 关联文件: apps/web/vite.config.ts, apps/web/src/analyticsConfig.ts, apps/web/src/__tests__/analytics-scripts.test.ts
- 标签: vite, transform-index-html, cloudflare-analytics, goatcounter, html-escaping

## [LRN-20261230-001] 听音扒谱的跨小节延音

**状态** resolved

- 连续吐音后接长音时，后续延续片段分别写成单音括号。把整个长音括起来可能将紧邻的同音前音并入同一连线。
- 生成后用 parse 和 scheduleNotes 比较实际发声事件，忽略用于高亮的静默延续事件。弱起用显式元信息放宽首尾少拍校验，保留中间小节的诊断。

## [LRN-20270101-001] M 站搜索框中文输入法组合被打断

**状态**: resolved

- 受控搜索框直接把 IME 组合中的中间拼音同步到 URL 查询参数，会触发路由/受控值刷新并打断中文组合输入。
- 搜索框需要维护本地草稿值，在 `compositionstart` 到 `compositionend` 期间只更新草稿、不回写 URL；组合结束后再把最终文本同步到查询参数，空值/外部返回时再同步草稿。

### 元数据
- 来源: user_request
- 关联文件: apps/web/src/m/pages/HomePage.tsx
- 标签: m-site, search, ime, composition, controlled-input

## [LRN-20270102-001] 交互式 Tooltip 点击内容按钮时因触发器失焦提前关闭

**状态**: resolved

- 点击 portal 气泡内的确认按钮会让触发器 `blur`，`relatedTarget` 正是气泡内按钮；`Tooltip` 若在 `handleBlur` 无条件 `close()`，popover 会在 `pointerup` 前卸载，确认按钮收不到 `click`。
- 交互式气泡的 `handleBlur` 需检查 `event.relatedTarget` 是否位于 `.hh-tooltip-interactive` 内，是则保持打开。

### 元数据
- 来源: user_request
- 关联文件: apps/web/src/components/ui/Tooltip.tsx, apps/web/src/components/ui/tooltipFocus.ts
- 标签: tooltip, focus, popover, delete-confirm
