"""Prepare two public research figure crops for local benchmarking."""
from io import BytesIO
from pathlib import Path
from urllib.request import urlopen

from PIL import Image

ROOT = Path(__file__).parent
BASE = 'https://arxiv.org/html/2512.14758v1/'
FIGURES = [
    ('fig01_jianpu.png', 'print-arxiv.png', (130, 14, 2301, 447)),
    ('fig11_omr_validation.png', 'print-arxiv-dense.png', (260, 116, 3030, 796)),
]

if __name__ == '__main__':
    (ROOT / 'samples').mkdir(exist_ok=True)
    for source, target, box in FIGURES:
        with urlopen(BASE + source, timeout=25) as response:
            image = Image.open(BytesIO(response.read()))
            image.crop(box).convert('L').save(ROOT / 'samples' / target)
