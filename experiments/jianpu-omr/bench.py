"""Measure independently transcribed rows and a confidence-routed hybrid."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
import re
import subprocess
import time

import cv2
from local import recognize

ROOT = Path(__file__).parent.resolve()
RESULTS = ROOT / 'results'
MODEL = 'opencode-go/deepseek-v4.1-flash'
STRUCTURED = False
PROMPT = ("只根据图片逐行转写简谱，每个谱行输出一个以 Q 和空格开头的行。"
          "保留每个数字、小节线 | 和结束线 ||。音符正上方的每个独立点写一个撇号 '，"
          "正下方每个独立点写一个逗号，右边的附点写句号，下划线写 /。"
          "弧线写半角括号，括号起止紧贴两端音符。弧可以跨小节，也可和八度点共存。"
          "保留行内顺序，别补音。只输出 Q 行，不要解释。")


STRUCTURED_PROMPT = (
    '逐行读图片中的简谱。只输出 JSON 数组，每个谱行为一个对象。'
    'digits 是从左到右的音符数字字符串；octaves 是与数字等长的数组，'
    '普通音为 0，每个数字正上方单独的点记 +1，两个点记 +2，下面的点用 -1。'
    '不要把弧线、弧线的碎片或其它音的点当成该音的八度。'
    'slurs 是弧的起止音序号对，音序号从 1 开始。点与弧独立判断。'
    'bars 是小节线前已有的音符数，end 是行尾是否为双竖线。'
    '每一行重新编号。例：[{"digits":"5362","octaves":[1,0,0,-1],'
    '"slurs":[[1,2]],"bars":[2],"end":true}]。'
)


def structured_rows(text):
    value = json.loads(re.sub(r'^```(?:json)?\s*|\s*```$', '', text.strip()))
    rows = []
    for row in value:
        digits = row['digits']
        octaves = row['octaves']
        if not re.fullmatch(r'[0-7]+', digits) or len(digits) != len(octaves):
            raise ValueError('Invalid digits or octave count')
        if not all(type(o) is int and -3 <= o <= 3 for o in octaves):
            raise ValueError('Invalid octave')
        tokens = [d + ("'" * o if o >= 0 else ',' * -o) for d, o in zip(digits, octaves)]
        for a, b in row['slurs']:
            if not 1 <= a < b <= len(tokens):
                raise ValueError('Invalid arc')
            tokens[a-1] = '(' + tokens[a-1]
            tokens[b-1] += ')'
        for n in sorted(set(row['bars']), reverse=True):
            if not 1 <= n <= len(digits):
                raise ValueError('Invalid bar')
            if not (n == len(digits) and row['end']):
                tokens.insert(n, '|')
        if row['end']:
            tokens.append('||')
        rows.append(' '.join(tokens))
    return rows


def cloud(image, tag, draft=None):
    # Persist only agent output, usage and status, never configuration or input events.
    output = RESULTS / f'{tag}.json'
    if output.exists():
        cached = json.loads(output.read_text())
        if not cached['error']:
            return cached
    start = time.perf_counter()
    args = ['pi', '--no-extensions', '--no-mcp', '--no-skills', '--no-context-files',
            '--no-tools', '--no-session', '--no-approve', '--model',
            MODEL, '--thinking', 'off', '--mode', 'json', '-p',
            '@' + str(image), (STRUCTURED_PROMPT if STRUCTURED else PROMPT) + (f'\n下方是待复核的本地初稿，以图片为准。\nQ {draft}' if draft else '')]
    result = {'rows': [], 'usage': None, 'error': None}
    try:
        process = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=95)
        for line in process.stdout.splitlines():
            try:
                event = json.loads(line)
            except ValueError:
                continue
            msg = event.get('message', {})
            if event.get('type') == 'message_end' and msg.get('role') == 'assistant':
                result['text'] = '\n'.join(b['text'] for b in msg['content'] if b['type'] == 'text')
                result['rows'] = re.findall(r'^Q(?:[：:]\s*|[ \t]+)([^\n]+)', result['text'], re.M)
                result['usage'] = msg.get('usage')
                result['error'] = msg.get('errorMessage') or None
                if STRUCTURED and not result['error']:
                    try:
                        result['rows'] = structured_rows(result['text'])
                    except (KeyError, ValueError, TypeError) as exc:
                        result['error'] = f'Invalid structured output: {type(exc).__name__}'

        if not result['rows'] or process.returncode:
            result['error'] = result['error'] or 'No Q rows or PI failed'
    except subprocess.TimeoutExpired:
        result['error'] = 'PI timed out after 95 s'
    result['seconds'] = round(time.perf_counter() - start, 3)
    output.write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n')
    return result


def features(row):
    digits, octaves, arcs = [], [], []
    arc_start = None
    for m in re.finditer(r'[()]|[0-7][\',]*', row):
        s = m[0]
        if s == '(':
            arc_start = len(digits)
        elif s == ')':
            arcs.append((arc_start, len(digits)-1))
            arc_start = None
        else:
            digits.append(s[0])
            octaves.append(s.count("'") - s.count(','))
    if arc_start is not None:
        arcs.append((arc_start, None))
    return digits, octaves, arcs


def test(case, online, page_only):
    name = Path(case['file']).stem
    path = ROOT / 'samples' / case['file']
    image = cv2.imread(str(path), cv2.IMREAD_GRAYSCALE)
    if image is None:
        raise ValueError(f'Cannot load {path}')
    t = time.perf_counter()
    local = recognize(image)
    local_seconds = round(time.perf_counter() - t, 4)
    entry = {**case, 'local': local, 'local_seconds': local_seconds}
    if online:
        entry['cloud'] = cloud(path, name + '-page')
        hybrid = []
        for i, row in enumerate(local):
            if page_only or not row['flags']:
                continue
            y = row['center_y']
            h = row['height']
            crop = RESULTS / f'{name}-{i+1}-crop.png'
            cv2.imwrite(str(crop), image[max(0, int(y-3.1*h)):int(y+2.4*h)])
            hybrid.append({'row': i, **cloud(crop, f'{name}-{i+1}-review', row['source'])})
        entry['hybrid'] = hybrid
    return entry


def comparison(truth, predictions):
    stats = dict(rows=len(truth), predicted_rows=len(predictions), digit_rows=0,
                 octave_rows=0, arc_rows=0, exact_rows=0)
    for expected, actual in zip(truth, predictions):
        a, b = features(expected), features(actual)
        stats['digit_rows'] += a[0] == b[0]
        stats['octave_rows'] += a[0] == b[0] and a[1] == b[1]
        stats['arc_rows'] += a[0] == b[0] and a[2] == b[2]
        stats['exact_rows'] += re.sub(r'\s', '', expected) == re.sub(r'\s', '', actual)
    return stats


def main():
    global MODEL, RESULTS, STRUCTURED
    parser = argparse.ArgumentParser()
    parser.add_argument('--cloud', action='store_true')
    parser.add_argument('--jobs', type=int, default=2)
    parser.add_argument('--manifest', default='manifest.json')
    parser.add_argument('--model', default=MODEL)
    parser.add_argument('--whole-page-only', action='store_true')
    parser.add_argument('--structured', action='store_true', help='digits, octave, arcs and bars only')
    args = parser.parse_args()
    if args.model != MODEL:
        RESULTS /= re.sub(r'[^\w.-]', '_', args.model)
    STRUCTURED = args.structured
    if STRUCTURED:
        RESULTS /= "structured"
    MODEL = args.model
    RESULTS.mkdir(exist_ok=True, parents=True)
    cases = json.loads((ROOT / args.manifest).read_text())
    with ThreadPoolExecutor(max_workers=args.jobs if args.cloud else 1) as pool:
        entries = list(pool.map(lambda case: test(case, args.cloud, args.whole_page_only), cases))
    for entry in entries:
        rows = entry['rows']
        local = [r['source'] for r in entry['local']]
        entry['metrics'] = {'local': comparison(rows, local)}
        if args.cloud:
            hybrid = local.copy()
            for review in entry['hybrid']:
                if not review['error'] and len(review['rows']) == 1:
                    hybrid[review['row']] = review['rows'][0]
            if not args.whole_page_only:
                entry['metrics']['hybrid'] = comparison(rows, hybrid)
            entry['metrics']['cloud'] = comparison(rows, entry['cloud']['rows'])
        print(entry['file'], entry['metrics'], flush=True)
    suffix = 'cloud' if args.cloud else 'local'
    filename = f'{Path(args.manifest).stem}-{suffix}.json'
    (RESULTS / filename).write_text(json.dumps(entries, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
