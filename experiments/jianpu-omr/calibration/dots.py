"""Train/evaluate an optional CPU classifier for a single low-octave dot."""
import base64
import hashlib
import json
import platform
import sys
from pathlib import Path

import cv2
import numpy as np


def features(image, box):
    """Normalize the area just below a numeral, including common underline negatives."""
    x, y, w, h = (box[key] for key in ('x', 'y', 'w', 'h'))
    center = x + w / 2
    left, right = round(center - h * .36), round(center + h * .36)
    top, bottom = round(y + h), round(y + h * 2.45)
    if h < 8 or left < 0 or top < 0 or right > image.shape[1] or bottom > image.shape[0]:
        return None
    patch = cv2.resize(image[top:bottom, left:right], (12, 20), interpolation=cv2.INTER_AREA)
    background = max(1, float(np.percentile(patch, 85)))
    return np.clip(1 - patch.astype(np.float32) / background, 0, 1).ravel()


def decode(data):
    return cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_GRAYSCALE)


def synthetic(rng, label):
    image = np.full((94, 65), rng.integers(198, 256), dtype=np.uint8)
    h = int(rng.integers(17, 28))
    x, y, w = 24, 8, round(h * .58)
    center = round(x + w / 2)
    ink = int(rng.integers(0, 80))
    underline = rng.random() < .55
    if underline:
        for k in range(int(rng.integers(1, 3))):
            row = y + h + round((.12 + k * .14) * h)
            cv2.line(image, (center - h, row), (center + h, row), ink, int(rng.integers(1, 3)))
    if label:
        offset = rng.uniform(.42, .95) if underline else rng.uniform(.15, .48)
        cv2.circle(image, (center + int(rng.integers(-2, 3)), y + h + round(offset * h)),
                   int(rng.integers(1, 4)), ink, -1)
    for _ in range(int(rng.integers(0, 4))):
        image[rng.integers(y + h, y + 2 * h), center + rng.integers(-h // 3, h // 3)] = ink
    if rng.random() < .5:
        image = cv2.GaussianBlur(image, (3, 3), rng.uniform(.4, 1.4))
    return features(image, dict(x=x, y=y, w=w, h=h))


def progress(phase, done=None, total=None, unit=None):
    print(json.dumps(dict(phase=phase, done=done, total=total, unit=unit)), flush=True)


def train(output, seed, labels_path=None):
    rng = np.random.default_rng(seed)
    samples = [[], []]
    progress('synthetic', 0, 1280, 'tiles')
    for label, group in enumerate(samples):
        for index in range(640):
            group.append(synthetic(rng, label))
            if (index + 1) % 128 == 0:
                progress('synthetic', label * 640 + index + 1, 1280, 'tiles')
    inputs = hashlib.sha256()
    real = [0, 0]
    if labels_path:
        inputs.update(labels_path.read_bytes())
        rows = json.loads(labels_path.read_text())
        progress('labels', 0, len(rows), 'tiles')
        for index, row in enumerate(rows, 1):
            label = row['dot']
            if type(label) is not int or label not in (0, 1):
                raise ValueError('dot requires a confirmed label of 0 or 1')
            data = (labels_path.parent / row['image']).read_bytes()
            inputs.update(data)
            image = decode(data)
            item = features(image, row['box']) if image is not None else None
            if item is None:
                raise ValueError('training image or note box is invalid')
            real[label] += 1
            samples[label].extend([item] * 16)
            if index % 16 == 0 or index == len(rows):
                progress('labels', index, len(rows), 'tiles')
    # Ridge classifier on raw pixels. Margins near zero leave the baseline result intact.
    progress('fit')
    X = np.asarray(samples[0] + samples[1], dtype=np.float64)
    y = np.array([-1.] * len(samples[0]) + [1.] * len(samples[1]))
    mean = X.mean(axis=0)
    X -= mean
    covariance = cv2.gemm(X, X, 1., None, 0., flags=cv2.GEMM_1_T)
    projection = (X * (y - y.mean())[:, None]).sum(axis=0)
    weights = np.linalg.solve(covariance + np.eye(X.shape[1]) * 6, projection)
    result = dict(version=1, seed=seed, weights=weights.tolist(), bias=float(y.mean() - (mean * weights).sum()),
                  margin=.55, real=real, synthetic_per_class=640, inputs=inputs.hexdigest(),
                  environment=dict(python=platform.python_version(), numpy=np.__version__, opencv=cv2.__version__))
    output.parent.mkdir(parents=True, exist_ok=True)
    progress('weights')
    with output.open('x') as file:
        json.dump(result, file)


def predict(request):
    model = json.loads(Path(request['model']).read_text())
    weights = np.asarray(model['weights'])
    if model['version'] != 1 or weights.shape != (240,) or not np.isfinite(weights).all():
        raise ValueError('invalid dot model')
    image = decode(base64.b64decode(request['image']))
    result = []
    for box in request['boxes']:
        values = features(image, box)
        score = None if values is None else float((values * weights).sum() + model['bias'])
        # Only propose a new dot. The baseline keeps notes with any detected octave mark.
        result.append(-1 if score is not None and score >= model['margin'] else None)
    return result


if __name__ == '__main__':
    if len(sys.argv) > 1:
        train(Path(sys.argv[1]), int(sys.argv[2]), Path(sys.argv[3]) if len(sys.argv) == 4 else None)
    else:
        print(json.dumps(predict(json.load(sys.stdin))))
