"""把一张图交给 Python 几何识别，输出灰度原图、几何结果与候选图，供 geometry-check.ts 对比。

    .venv/bin/python -B geometry-dump.py <image> <out-dir>
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np

from local import recognize
from recognition_input import (
    arch_components,
    beam_segments,
    edge_curve_components,
    faint_bar_candidate,
    image_candidate,
    parenthesis_components,
)


def write_binary(path: Path, binary: np.ndarray) -> None:
    """binary 为 0/255 的图，存成 0/1 的墨迹掩码。"""
    path.write_bytes(np.uint8(binary == 0).tobytes())


def main() -> None:
    image, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    gray = cv2.imread(str(image), cv2.IMREAD_GRAYSCALE)
    if gray is None:
        raise SystemExit(f"无法读取图片：{image}")
    (out / "gray.raw").write_bytes(gray.tobytes())
    rows = recognize(gray)
    (out / "python.json").write_text(json.dumps({"width": gray.shape[1], "height": gray.shape[0], "rows": rows}, ensure_ascii=False, indent=2))

    scale = max(18, round(min(gray.shape) * .024))
    window = max(15, round(scale * 1.15) | 1)
    adaptive = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, window, 12)
    (out / "printed.raw").write_bytes(np.uint8(adaptive == 0).tobytes())
    printed = {
        "beams": beam_segments(np.uint8(adaptive == 0), scale),
        "edge_curves": edge_curve_components(adaptive, scale),
        "parentheses": parenthesis_components(adaptive),
    }
    (out / "printed.json").write_text(json.dumps(printed, ensure_ascii=False, indent=2))

    faint = faint_bar_candidate(gray)
    if faint:
        binary = np.where(gray < int(np.argmax(np.bincount(gray.ravel(), minlength=256))) - 14, 0, 255).astype('uint8')
        write_binary(out / "faint.raw", binary)
        (out / "faint.json").write_text(json.dumps({"present": True, "curves": faint["curves"]}, ensure_ascii=False, indent=2))
    else:
        (out / "faint.json").write_text(json.dumps({"present": False}))

    print(f"{gray.shape[1]}x{gray.shape[0]} → {len(rows)} 行")


if __name__ == "__main__":
    main()
