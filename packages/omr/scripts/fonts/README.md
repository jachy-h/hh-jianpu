# 数字模板字体

`src/geometry/templates.json` 由 `scripts/gen-templates.py` 用这里的字体离线生成。字体随仓库提交，生成结果不依赖本机系统字体。

## 来源

- 项目：Liberation Fonts 2.1.5（https://github.com/liberationfonts/liberation-fonts）
- 发行包：Debian `fonts-liberation2` 2.1.5-1（`fonts-liberation2_2.1.5-1_all.deb`）
- 许可证：SIL Open Font License 1.1，见 `LICENSE_LIBERATION`
- 字体文件未做修改

| 文件 | SHA-256 |
| --- | --- |
| `LiberationSans-Regular.ttf` | `8d91388f1d3604b3b8ae0e3ee2d140e50cd6122f9214514f4aca772540a4076d` |
| `LiberationSans-Bold.ttf` | `ba0e0dc3f7aca5b0afbc31e800531ee43be3aa79ae35b2ef1f6470a9547765c4` |
| `LiberationMono-Regular.ttf` | `6b3809450cf6253b36d157198dc15004a5fbade9abad5543c377feb7bb29139c` |

## 为什么用这三款

原模板使用 macOS 的 Arial / Arial Bold / Courier New，只能在特定机器上复现，且不可随项目分发。Liberation Sans 与 Arial、Liberation Mono 与 Courier New 字形宽度兼容，换成固定字体后跨平台结果一致，同时尽量保留原有匹配效果。

## 重新生成

在仓库根目录执行：

```sh
experiments/jianpu-omr/.venv/bin/python -B packages/omr/scripts/gen-templates.py
```

生成后会覆盖 `packages/omr/src/geometry/templates.json`，需要重跑回归：

```sh
node --import tsx experiments/jianpu-omr/verify-love-score.mjs
pnpm omr:eval --dataset local-data/omr --split validation --out local-runs/validation
```

`JIANPU_OMR_FONTS` 仍可临时指定其他字体，但正式模板必须用默认字体生成。
