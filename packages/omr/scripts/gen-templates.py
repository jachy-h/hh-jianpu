"""生成几何识别用的数字模板（16×24），与 local.py::normalize 完全同一套处理。

    experiments/jianpu-omr/.venv/bin/python -B packages/omr/scripts/gen-templates.py

默认使用本目录 fonts/ 下固定版本的 Liberation 字体（SIL OFL 1.1，可再分发）。
字体随仓库提交，不读取系统字体，macOS / Linux / CI 的生成结果一致。

可用 JIANPU_OMR_FONTS 覆盖（路径列表，使用系统分隔符），仅用于临时实验；
正式模板必须用默认字体生成并重跑评测。
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / "packages/omr/src/geometry/templates.json"
FONTS = Path(__file__).resolve().parent / "fonts"
DEFAULT_FONTS = ("LiberationSans-Regular.ttf", "LiberationSans-Bold.ttf", "LiberationMono-Regular.ttf")


def normalize(ink: np.ndarray) -> np.ndarray:
    points = cv2.findNonZero(ink)
    x, y, w, h = cv2.boundingRect(points)
    return cv2.resize(ink[y:y + h, x:x + w], (16, 24), interpolation=cv2.INTER_AREA) / 255


def font_paths() -> list[Path]:
    configured = os.environ.get("JIANPU_OMR_FONTS")
    if configured:
        return [Path(item) for item in configured.split(os.pathsep)]
    return [FONTS / name for name in DEFAULT_FONTS]


def main() -> None:
    templates: list[dict[str, object]] = []
    used: list[str] = []
    for path in font_paths():
        if not path.is_file():
            continue
        used.append(path.name)
        font = ImageFont.truetype(str(path), 40)
        for digit in "01234567":
            image = Image.new("L", (60, 60))
            ImageDraw.Draw(image).text((30, 30), digit, fill=255, font=font, anchor="mm")
            values = normalize(np.array(image)).ravel().round(4).tolist()
            templates.append({"digit": int(digit), "font": path.name, "values": values})

    if not templates:
        raise SystemExit("没有找到任何可用字体；用 JIANPU_OMR_FONTS 指定。")

    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        "version": 1,
        "size": [16, 24],
        "fonts": used,
        "templates": templates,
    }, ensure_ascii=False) + "\n")
    print(f"{OUT}：{len(templates)} 个模板，字体 {', '.join(used)}")


if __name__ == "__main__":
    main()
