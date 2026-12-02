"""Replay a two-engine local route using observed outputs, without truth at inference."""
from collections import Counter
import json
from pathlib import Path
from statistics import median

from bench import comparison, features

ROOT = Path(__file__).parent / 'results'


def combine():
    candidates = json.loads((ROOT / 'jpeditor.json').read_text())
    paths = [ROOT / f'{name}-local.json' for name in ('manifest', 'print', 'print-dense')]
    geometry = {c['file']: c for path in paths for c in json.loads(path.read_text())}
    out = []
    for case in candidates:
        geo = geometry[case['file']]
        simple = [r['source'] for r in geo['local']]
        full = case['jpeditor_rows']
        compatible = len(simple) == len(full) and all(
            len(features(a)[0]) == len(features(b)[0]) for a, b in zip(simple, full)
        )
        # The geometry-only path is used for supported, consistently split rows.
        # Fragmented arcs alone are allowed because read() already joins them.
        stable = all(set(r['flags']) <= {'fragmented-arc'} for r in geo['local'])
        route = 'geometry' if simple and compatible and stable else 'jpeditor'
        rows = simple if route == 'geometry' else full
        out.append({'file': case['file'], 'synthetic': case['synthetic'],
                    'expected': case['rows'], 'route': route, 'rows': rows,
                    'metrics': comparison(case['rows'], rows),
                    'jpeditor_metrics': comparison(case['rows'], full),
                    'total_local_seconds': geo['local_seconds'] + case['seconds']})
    (ROOT / 'combined-local.json').write_text(json.dumps(out, indent=2) + '\n')
    for is_synthetic in (True, False):
        cases = [c for c in out if c['synthetic'] == is_synthetic]
        mixed_metrics = sum((Counter(c['metrics']) for c in cases), Counter())
        full_metrics = sum((Counter(c['jpeditor_metrics']) for c in cases), Counter())
        print('synthetic' if is_synthetic else 'print', 'combined', dict(mixed_metrics),
              'jpeditor', dict(full_metrics), 'median seconds',
              round(median(c['total_local_seconds'] for c in cases), 3))
    for case in out:
        print(case['file'], case['route'], case['metrics']['exact_rows'])


if __name__ == '__main__':
    combine()
