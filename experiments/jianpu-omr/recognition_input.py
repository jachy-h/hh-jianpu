"""Prepare a contrast candidate when a digital score has faint vertical barlines."""
import base64
import json
import sys

import cv2
import numpy as np

from local import recognize


def faint_bar_candidate(gray):
    height, width = gray.shape
    counts = np.bincount(gray.ravel(), minlength=256)
    background = int(np.argmax(counts))
    if background < 235 or counts[background] < gray.size * .55:
        return None

    threshold = background - 14
    faint = np.uint8((gray >= 175) & (gray < threshold))
    length = max(18, round(min(width, height) * .024))
    vertical = cv2.morphologyEx(faint, cv2.MORPH_OPEN, np.ones((length, 1), dtype='uint8'))
    _, _, boxes, _ = cv2.connectedComponentsWithStats(vertical)
    bar_rows = []
    for _, y, w, h, _ in boxes[1:]:
        if h >= 7 * w and h <= height * .18:
            center = y + h / 2
            if all(abs(center - previous) >= length for previous in bar_rows):
                bar_rows.append(center)
    if len(bar_rows) < 3:
        return None

    binary = np.where(gray < threshold, 0, 255).astype('uint8')
    candidate = image_candidate(binary, length)
    if candidate:
        candidate['curves'] = arch_components(binary, length)
    return candidate


def beam_segments(ink, scale):
    length = max(10, round(scale * .65))
    thickness = max(4, scale // 4)
    horizontal = cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ones((1, length), dtype='uint8'))
    _, _, spans, _ = cv2.connectedComponentsWithStats(horizontal)
    beams = [[int(x), int(y), int(x + w), int(y)] for x, y, w, h, _ in spans[1:]
             if w >= h * 4 and h <= thickness]
    # 细线稍有倾斜时，水平开运算会将它拆为短段。只从原本连通的
    # 笔画中补找近似直线，以免用不同音符的独立减时线拼成共梁。
    _, labels, boxes, _ = cv2.connectedComponentsWithStats(ink)
    for index, (x, y, w, h, _) in enumerate(boxes[1:], 1):
        if w < length or w < h * 4 or h <= 1:
            continue
        ys, xs = np.where(labels[y:y + h, x:x + w] == index)
        offset_x = xs - xs.mean()
        offset_y = ys - ys.mean()
        slope = np.mean(offset_x * offset_y) / np.mean(offset_x ** 2)
        if not .02 <= abs(slope) <= .18:
            continue
        residual = offset_y - slope * offset_x
        if np.ptp(residual) > thickness:
            continue
        left_y = float(y + ys.mean() - slope * xs.mean())
        right_y = float(left_y + slope * (w - 1))
        beams.append([int(x), left_y, int(x + w - 1), right_y])
    return beams


def image_candidate(binary, scale):
    beams = beam_segments(np.uint8(binary == 0), scale)
    ok, image = cv2.imencode('.png', binary)
    if not ok:
        return None
    return {'image': base64.b64encode(image.tobytes()).decode('ascii'), 'beams': beams}


def arch_components(binary, scale):
    _, labels, boxes, _ = cv2.connectedComponentsWithStats(np.uint8(binary == 0))
    curves = []
    for index, (x, y, w, h, _) in enumerate(boxes[1:], 1):
        if w < scale or h < 4 or w < 2.5 * h:
            continue
        ys, xs = np.where(labels[y:y + h, x:x + w] == index)
        middle = ys[(xs >= w * .4) & (xs <= w * .6)]
        edges = [ys[xs <= w * .17], ys[xs >= w * .83]]
        if middle.size and all(edge.size and edge.mean() - middle.mean() >= h * .28 for edge in edges):
            curves.append([int(x), int(y + h), int(x + w - 1)])
    return curves


def edge_curve_components(binary, scale):
    _, labels, boxes, _ = cv2.connectedComponentsWithStats(np.uint8(binary == 0))
    edges = []
    for index, (x, y, w, h, _) in enumerate(boxes[1:], 1):
        if h < 4 or w < scale * .5 or w < h * 1.4:
            continue
        ys, xs = np.where(labels[y:y + h, x:x + w] == index)
        first = ys[xs <= w * .2]
        last = ys[xs >= w * .8]
        if first.size and last.size:
            rise = first.mean() - last.mean()
            if abs(rise) >= h * .35:
                edges.append([int(x), int(y + h), int(x + w - 1), bool(rise > 0)])
    return edges


def parenthesis_components(binary):
    _, labels, boxes, _ = cv2.connectedComponentsWithStats(np.uint8(binary == 0))
    result = []
    for index, (x, y, w, h, _) in enumerate(boxes[1:], 1):
        # 括号按邻近音符大小复核，整页扫描与单行裁图可共用同一规则。
        if h < 8 or w < h * .08 or w > h * .5:
            continue
        ys, xs = np.where(labels[y:y + h, x:x + w] == index)
        top = xs[ys < h * .22]
        middle = xs[(ys > h * .39) & (ys < h * .61)]
        bottom = xs[ys > h * .78]
        if not top.size or not middle.size or not bottom.size:
            continue
        left = top.mean() - middle.mean()
        right = bottom.mean() - middle.mean()
        if min(left, right) >= w * .30 or max(left, right) <= -w * .30:
            result.append([int(x), int(y), int(w), int(h), bool(left > 0)])
    return result


if __name__ == '__main__':
    data = np.frombuffer(sys.stdin.buffer.read(), np.uint8)
    gray = cv2.imdecode(data, cv2.IMREAD_GRAYSCALE)
    candidate = faint_bar_candidate(gray)
    try:
        geometry = recognize(gray)
    except (cv2.error, OSError, RuntimeError):
        geometry = None
    scale = max(18, round(min(gray.shape) * .024))
    window = max(15, round(scale * 1.15) | 1)
    adaptive = cv2.adaptiveThreshold(gray, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                     cv2.THRESH_BINARY, window, 12)
    printed = image_candidate(adaptive, scale)
    if printed:
        printed['edge_curves'] = edge_curve_components(adaptive, scale)
        printed['parentheses'] = parenthesis_components(adaptive)
    print(json.dumps({'geometry': geometry, 'contrast': candidate, 'printed': printed}))
