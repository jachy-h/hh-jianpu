"""Compare PP-OCR text recognition alone and as the digit reader for geometry."""
import json
from pathlib import Path
import re
import time

import cv2
from rapidocr_onnxruntime import RapidOCR

from bench import comparison
from local import recognize

ROOT = Path(__file__).parent.resolve()


def run():
    ocr = RapidOCR(intra_op_num_threads=1, inter_op_num_threads=1)

    def digit_image(patch):
        padded = cv2.copyMakeBorder(patch, 2, 2, 2, 2, cv2.BORDER_CONSTANT, value=255)
        enlarged = cv2.resize(padded, (0, 0), fx=2, fy=2, interpolation=cv2.INTER_CUBIC)
        readings, _ = ocr(enlarged, use_det=False, use_cls=False)
        return readings[0][0] if readings else None

    records = []
    for name in ('manifest.json', 'print.json'):
        for case in json.loads((ROOT / name).read_text()):
            image = cv2.imread(str(ROOT / 'samples' / case['file']), 0)
            start = time.perf_counter()
            regions, _ = ocr(image, use_cls=False)
            full_seconds = time.perf_counter() - start
            start = time.perf_counter()
            rows = recognize(image, digit_image)
            digit_seconds = time.perf_counter() - start
            metrics = comparison(case['rows'], [r['source'] for r in rows])
            records.append({**case, 'full_ocr_seconds': full_seconds,
                            'full_ocr_regions': regions, 'ocr_geometry_seconds': digit_seconds,
                            'ocr_geometry_rows': rows, 'metrics': metrics})
            print(case['file'], round(full_seconds, 3), round(digit_seconds, 3),
                  metrics, flush=True)
    (ROOT / 'results' / 'rapidocr.json').write_text(
        json.dumps(records, indent=2, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    run()
