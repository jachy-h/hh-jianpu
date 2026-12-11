"""把 OCR 模型动态量化成 int8，产出一个可直接给 OMR_MODELS 用的模型目录。

用法（仓库根目录）：

    cd experiments/jianpu-omr
    uv pip install --python .venv/bin/python onnx
    .venv/bin/python -B quantize.py --src vendor/jpeditor/public/redist/ocr \
        --out ../../local-runs/int8-models

输出目录包含 det（不量化）、rec（量化）和字典，文件名与 jpeditor 的 runtime 约定一致，
因此可以：

    OMR_MODELS=$PWD/local-runs/int8-models node experiments/jianpu-omr/calibration/cli.mjs eval ...

注：只量化 rec。det 的耗时占比小（整页一次 960×960），先不动，减少变量。
"""
from __future__ import annotations

import argparse
import shutil
from pathlib import Path

import numpy as np

REC = "ch_PP-OCRv6_small_rec_infer.onnx"
DET = "ch_PP-OCRv4_det_infer.onnx"
DICT = "ppocrv6_dict.txt"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default="vendor/jpeditor/public/redist/ocr")
    parser.add_argument("--out", default="../../local-runs/int8-models")
    parser.add_argument("--per-channel", action="store_true")
    args = parser.parse_args()

    src, out = Path(args.src), Path(args.out)
    for name in (REC, DET, DICT):
        if not (src / name).is_file():
            raise SystemExit(f"缺模型文件：{src / name}")

    from onnxruntime.quantization import QuantType, quantize_dynamic

    out.mkdir(parents=True, exist_ok=True)
    target = out / REC
    print(f"量化 {src / REC} → {target}")
    quantize_dynamic(
        str(src / REC),
        str(target),
        weight_type=QuantType.QUInt8,
        per_channel=args.per_channel,
    )
    shutil.copy2(src / DET, out / DET)
    shutil.copy2(src / DICT, out / DICT)

    before = (src / REC).stat().st_size
    after = target.stat().st_size
    print(f"rec 体积：{before / 1048576:.1f} MiB → {after / 1048576:.1f} MiB（{after / before:.0%}）")

    # 冒烟：确认量化模型能被 onnxruntime 加载并跑通动态宽度输入。
    import onnxruntime as ort

    session = ort.InferenceSession(str(target), providers=["CPUExecutionProvider"])
    name = session.get_inputs()[0].name
    dummy = np.zeros((1, 3, 48, 320), dtype=np.float32)
    outputs = session.run(None, {name: dummy})
    print(f"加载与推理通过：{name} {dummy.shape} → {[o.shape for o in outputs]}")


if __name__ == "__main__":
    main()
