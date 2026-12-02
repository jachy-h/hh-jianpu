"""CPU-only baseline for isolated, single-voice numeral rows."""
from collections import defaultdict
from functools import lru_cache
from pathlib import Path
import os

import cv2
import numpy as np
from PIL import Image, ImageDraw, ImageFont

from fixtures import FONTS


def normalize(ink):
    points = cv2.findNonZero(ink)
    x, y, w, h = cv2.boundingRect(points)
    return cv2.resize(ink[y:y+h, x:x+w], (16, 24), interpolation=cv2.INTER_AREA) / 255


@lru_cache()
def templates():
    variants = []
    configured = os.environ.get('JIANPU_OMR_FONTS')
    paths = ([Path(face) for face in configured.split(os.pathsep)] if configured else
             [FONTS / face for face in ('Arial.ttf', 'Arial Bold.ttf', 'Courier New.ttf')] +
             [Path('/usr/share/fonts/truetype/dejavu') / face
              for face in ('DejaVuSans.ttf', 'DejaVuSans-Bold.ttf', 'DejaVuSansMono.ttf')])
    for path in paths:
        if not path.is_file():
            continue
        font = ImageFont.truetype(str(path), 40)
        for digit in '01234567':
            image = Image.new('L', (60, 60))
            ImageDraw.Draw(image).text((30, 30), digit, fill=255, font=font, anchor='mm')
            variants.append((digit, normalize(np.array(image))))
    if not variants:
        raise RuntimeError("Set JIANPU_OMR_FONTS to one or more installed TrueType fonts.")
    return variants


def read(image, threshold, digit_reader=None):
    _, ink = cv2.threshold(image, threshold, 255, cv2.THRESH_BINARY_INV)
    _, labels, stats, _ = cv2.connectedComponentsWithStats(ink)
    parts = [(i, *map(int, box)) for i, box in enumerate(stats) if i and box[-1] >= 3]
    glyphs = [p for p in parts if p[4] >= 9 and .32 < p[3] / p[4] < 1.25]
    if not glyphs:
        return []
    height = float(np.median([p[4] for p in glyphs]))
    groups = []
    for p in sorted(glyphs, key=lambda p: p[2] + p[4] / 2):
        cy = p[2] + p[4] / 2
        if not groups or abs(cy - groups[-1][0]) > height * .85:
            groups.append((cy, []))
        groups[-1][1].append(p)
    rows = []
    for _, group in groups:
        if len(group) < 3:
            continue
        group.sort(key=lambda p: p[1])
        centers = np.array([p[1] + p[3] / 2 for p in group])
        slope, intercept = np.polyfit(centers, [p[2] + p[4] / 2 for p in group], 1)
        tokens = []
        flags = set()
        for i, x, y, w, h, _ in group:
            glyph = normalize(np.uint8(labels[y:y+h, x:x+w] == i) * 255)
            distances = defaultdict(lambda: 1.)
            for digit, template in templates():
                distances[digit] = min(distances[digit], np.abs(glyph - template).mean())
            first, second = sorted(distances, key=distances.get)[:2]
            if distances[second] - distances[first] < .035:
                flags.add('digit-margin')
            if digit_reader is not None:
                candidate = digit_reader(image[y:y+h, x:x+w])
                if candidate in tuple("01234567"):
                    first = candidate
                else:
                    flags.add("ocr-unreadable")
            tokens.append(first)
        dots = defaultdict(int)
        intervals = []
        bars = []
        for i, x, y, w, h, area in parts:
            if any(i == p[0] for p in group):
                continue
            cx, cy = x + w / 2, y + h / 2
            dy = cy - (slope * cx + intercept)
            start = int(np.argmin(np.abs(centers - x)))
            end = int(np.argmin(np.abs(centers - (x+w))))
            nearest = int(np.argmin(np.abs(centers - cx)))
            if -3 * height < dy < -.77 * height and w >= 1.25 * height and w > 2.6 * h:
                intervals.append((x, x+w, start, end))
            elif .61 * height < abs(dy) < 1.82 * height and max(w, h) <= .34 * height:
                if abs(centers[nearest] - cx) < .32 * height:
                    dots[nearest] += 1 if dy < 0 else -1
            elif abs(dy) < .55 * height and h > .75 * height and w < .24 * height:
                bars.append(cx)
        merged = []
        for arc in sorted(intervals):
            if merged and arc[0] - merged[-1][1] < np.median(np.diff(centers)) * .7:
                last = merged.pop()
                merged.append((last[0], arc[1], last[2], arc[3]))
                flags.add('fragmented-arc')
            else:
                merged.append(arc)
        for j in range(len(tokens)):
            tokens[j] += "'" * max(0, dots[j]) + ',' * max(0, -dots[j])
        for x0, x1, a, b in merged:
            if a < b:
                if abs(centers[a] - x0) > height * .6 or abs(centers[b] - x1) > height * .6:
                    flags.add('arc-endpoint')
                tokens[a] = '(' + tokens[a]
                tokens[b] += ')'
            else:
                flags.add('arc-endpoint')
        for j in reversed(range(len(tokens))):
            right = centers[j+1] if j+1 < len(tokens) else float('inf')
            count = sum(centers[j] < x < right for x in bars)
            if count:
                tokens.insert(j+1, '||' if count >= 2 else '|')
        rows.append({'source': ' '.join(tokens), 'flags': sorted(flags), 'bar_xs': sorted(bars),
                     'center_y': float(np.median([p[2] + p[4]/2 for p in group])),
                     'height': height})
    return rows


def recognize(image, digit_reader=None):
    rows = read(image, 155, digit_reader)
    alternate = read(image, 200, digit_reader)
    for i, row in enumerate(rows):
        if len(rows) != len(alternate) or row['source'] != alternate[i]['source']:
            row['flags'].append('threshold-disagreement')
    return rows
