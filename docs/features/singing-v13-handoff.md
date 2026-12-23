# 哈哈简谱唱谱交接 · V13 合成男声

## 从哪里开始

打开「实验室 → 唱谱」（路由 `/labs/sing-score`），选「七个唱名」和「V13 · 合成男声」。Jennifer 仍为默认音色。V13 的第 5、7 级读 so、si，原有两套真人采样读 so、ti。切换音色应停止当前播放，曲谱保持原样。

网页加载的是离线导出的 SoundFont。浏览器按谱面实际音高播放，连唱和长音由播放器处理。训练目录里的整句试听为了适应男声音域降了八度，不能当作网页播放效果或网页音准的验收依据。应用仓库只包含运行所需的音源、署名、接入代码及测试，不含原始录音、权重或 Python 环境。

## 训练成果与限制

| 版本 | 主要变化 |
| --- | --- |
| V8 | 保留 PJS 日语男声基线，未混入 V13 |
| V9 | 改用 ACV-001 普通话男声，按曲目分组，训练、验证、测试分别为 1047、125、128 段 |
| V10 | 预测谐波强度、字头时长和音高过渡 |
| V11 | 在长元音中混入同一歌手的真实发声周期 |
| V12 | 学习音量、音高和字头变化，增加逐音音准校正 |
| V13 | 用 60628 帧训练单周期波形网络，用 28276 帧训练唱名字头网络，保留神经波形与采样混合方案 |

V13 参数和素材共 2570446 字节。外部候选录音未纳入本版。专项训练筛选后，目标组合 `r E` 只有 1 例，`s i` 没有直接样本，普通话 `s i0` 不能等同于 si。发音仍依赖音素组合，持续音有一定电子感。优先补同一歌手的 re、si 和相邻唱名连唱录音，再做盲听，避免只根据音准选版本。

同一首 13 音测试谱的最大绝对偏差，单位为音分。测量每音时长 42% 至 68% 区间的基频中位数。

| 整句试听 | DIO（用于校正） | Harvest（独立复测） |
| --- | ---: | ---: |
| V12 常速 | 1.34 | 3.37 |
| V13 常速 | 0.90 | 3.56 |
| V13 两倍速 | 1.38 | 2.53 |
| V13 四倍速 | 0.92 | 7.94 |

三档休止段测得峰值为 0。两种算法结果有差异，尤其是短音。以上数据来自开发用谱，不能证明 V13 的自然度或音准在所有曲谱上都优于 V12。

## 仓库维护

- `apps/web/public/labs/solfege/solfege-v13.sf2` 包含 C3 至 C5 的 15 个自然音采样，24 kHz 单声道，约 776 KiB。SHA-256 为 `22913fe044cf8cd1fbbfe334c8244e5c7d84f8f090f302878594be81f22de386`。
- `apps/web/src/adapters/audio/solfege-samples.ts` 注册 `solfege-v13`，按级数选同名最近采样后移调。字头标注见 `V13_MARKERS`。元音循环范围为 0.46 至 1.04 秒，交叉淡化 40 毫秒。超出采样音区时注意听音色变化。
- `apps/web/src/pages/SingingLabPage.tsx` 管理音色选项和独立署名入口。原真人音源的 GPL 说明不适用于 V13。
- `packages/core/src/player/{instrument,scheduler,synth}.ts` 传递唱名时长，仅对启用连唱的音源连接同声部相邻普通音。检查换气、休止、短顿音、暂停恢复及双声部边界。
- 来源为 [ACV-001 普通话分段版](https://github.com/Archivoice/ACV-001/releases/tag/v1.0_segment)，© 2025 YiChen Huang，演唱 Jonathan Huang 黃奕晨。分发音源时随附 [V13.txt](../../apps/web/public/labs/solfege/V13.txt)，保留来源、署名及改动说明，并遵循 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)。

## 本地再生成

需要原训练工作区，单独克隆应用仓库只能播放已导出的音源。在与应用目录并列的 `pjs-training/v13` 下使用原 `../trainenv/bin/python`。先复制工作目录再试验，脚本会覆盖同名输出。

1. `cycles.py` 和 `names.py` 依赖 V9 语料、标签、缓存和分组。已有权重时可跳过。保留现有 V9 至 V12 继承参数及素材。
2. `finish.py` 生成三档整句试听，`check.py` 和 `independent.py` 分别复测。历史记录见 `metrics.txt`、`independent.log`。
3. `export_sf2.py` 单独合成每个唱名。高于 C4 的采样降低真人波形占比，以改善高音 so 的基频稳定性。检查 `export.log` 和 `markers.txt`，同步替换 SF2、字头标注及校验值。不要重跑首次接入脚本 `install.py`，它针对接入前的源码。
4. 在应用根目录运行 `pnpm lint`、`pnpm test`、`pnpm build:web`。安装可用的 Playwright 与 Chromium 后运行 `node scripts/check-singing-browser.mjs`，必要时设置 `JIANPU_BROWSER_EXECUTABLE`。检查手机与桌面视口的六音色切换、发声、暂停继续和停止，再手听长音循环与快速 re、si。

## 合并验证记录

基于 7748e28，网页构建、lint、核心库 445 项测试以及 375×667 和 1280×800 浏览器播放检查通过。Web 测试 920/921 通过。个人练习账号切换用例在未加入 V13 的同一基线上也会报 `finishOld is not a function`，见 `apps/web/src/__tests__/practice-personal.test.ts:196`。本次未改账号同步逻辑。
