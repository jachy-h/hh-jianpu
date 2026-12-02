"""Cut review rows from the exact PNG used by OMR."""
import json
import math
from pathlib import Path
import sys

from PIL import Image

directory = Path(sys.argv[1])
with Image.open(directory / 'input.png') as image:
    for region in json.load(sys.stdin):
        top = max(0, math.floor(region['top'] * image.height))
        bottom = min(image.height, math.ceil(region['bottom'] * image.height))
        image.crop((0, top, image.width, bottom)).save(directory / region['file'])
