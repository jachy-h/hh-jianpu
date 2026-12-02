"""Print comparable row accuracy, routing outcomes and recorded inference costs."""
from collections import Counter
import json
from pathlib import Path
from statistics import median
import sys

from bench import comparison

ROOT = Path(__file__).parent


def summarize(path):
    cases = json.loads(path.read_text())
    print(path.name)
    for mode in cases[0]['metrics']:
        scores = Counter()
        requests = []
        elapsed = []
        for case in cases:
            scores.update(case['metrics'][mode])
            if mode == 'local':
                elapsed.append(case['local_seconds'])
            elif mode == 'cloud':
                requests.append(case['cloud'])
                elapsed.append(case['cloud']['seconds'])
            else:
                requests.extend(case['hybrid'])
                elapsed.append(case['local_seconds'] + sum(r['seconds'] for r in case['hybrid']))
        costs = [r['usage']['cost']['total'] for r in requests
                 if r.get('usage') and r['usage'].get('cost')]
        print(mode, dict(scores), 'median page s', round(median(elapsed), 4),
              'requests', len(requests), 'errors', sum(bool(r['error']) for r in requests),
              'reported cost USD', round(sum(costs), 7), 'usage records', len(costs))
    if 'hybrid' in cases[0]:
        changes = Counter()
        for c in cases:
            for review in c['hybrid']:
                i = review['row']
                if i >= len(c['rows']) or len(c['rows']) != len(c['local']):
                    changes['ambiguous row alignment'] += 1
                    continue
                if review['error'] or len(review['rows']) != 1:
                    changes['no usable revision'] += 1
                    continue
                old = comparison([c['rows'][i]], [c['local'][i]['source']])['exact_rows']
                new = comparison([c['rows'][i]], review['rows'])['exact_rows']
                changes[{1: 'fixed', 0: 'no exactness change', -1: 'regressed'}[new-old]] += 1
        print('hybrid reviews:', dict(changes))


if __name__ == '__main__':
    for arg in sys.argv[1:]:
        summarize(ROOT / arg)
