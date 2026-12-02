"""Use the complete local engine's source geometry to review low-resolution pages."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path

import cv2

import bench

ROOT = Path(__file__).parent.resolve()
RESULTS = ROOT / 'results' / 'routed-review'


def review(job):
    case, row_index, top, bottom = job
    image = cv2.imread(str(ROOT / 'samples' / case['file']), 0)
    name = Path(case['file']).stem + f'-{row_index+1}'
    crop = RESULTS / f'{name}-crop.png'
    cv2.imwrite(str(crop), image[top:bottom])
    proposed = bench.cloud(crop, name, case['jpeditor_rows'][row_index])
    return {**proposed, 'file': case['file'], 'row': row_index}


def main():
    RESULTS.mkdir(exist_ok=True)
    bench.RESULTS = RESULTS
    cases = json.loads((ROOT / 'results' / 'jpeditor.json').read_text())
    jobs = []
    for case in cases:
        rows = case['score']['rows']
        if not rows:
            continue
        sizes = sorted(n['bbox']['h'] for row in rows for n in row['nums'])
        if not sizes or sizes[len(sizes) // 2] >= 16:
            continue
        for index, row in enumerate(rows):
            h = sizes[len(sizes) // 2]
            centers = sorted(n['bbox']['y'] + n['bbox']['h']/2 for n in row['nums'])
            center = centers[len(centers) // 2]
            # Preserve room for the full arc and both octave zones.
            jobs.append((case, index, max(0, int(center - 3*h)), int(center + 2.25*h)))
    with ThreadPoolExecutor(max_workers=3) as pool:
        reviews = list(pool.map(review, jobs))
    by_name = {c['file']: c for c in cases}
    for result in reviews:
        case = by_name[result['file']]
        index = result['row']
        truth = [case['rows'][index]]
        before = bench.comparison(truth, [case['jpeditor_rows'][index]])
        after = bench.comparison(truth, result['rows'])
        result['before'] = before
        result['after'] = after
        print(result['file'], index+1, before['exact_rows'], after['exact_rows'],
              result['error'], result['seconds'])
    (RESULTS / 'summary.json').write_text(json.dumps(reviews, indent=2) + '\n')


if __name__ == '__main__':
    main()
