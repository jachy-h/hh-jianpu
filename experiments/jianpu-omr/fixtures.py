"""Deterministically render focused, original test phrases.

历史夹具生成脚本：合成样张用 macOS 系统字体渲染后已作为 JPG 提交，属于测试数据，
不随产品分发。产品识谱模板不使用这些字体，见 packages/omr/scripts/fonts/README.md。
"""
import json
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).parent.resolve()
FONTS = Path('/System/Library/Fonts/Supplemental')
STYLES = [
    ('clean', 'Arial.ttf', 1, 0, 95),
    ('serif', 'Georgia.ttf', 1, 0, 95),
    ('compressed', 'Times New Roman.ttf', .56, 0, 29),
    ('tilted', 'Arial Narrow Bold.ttf', .83, 1.4, 65),
]


def build():
    samples = ROOT / 'samples'
    samples.mkdir(exist_ok=True)
    rng = random.Random(351)
    manifest = []
    for style, font_name, scale, angle, quality in STYLES:
        for page in range(2):
            image = Image.new('L', (650, 378), 255)
            pen = ImageDraw.Draw(image)
            font = ImageFont.truetype(str(FONTS / font_name), 32)
            rows = []
            for row in range(3):
                y = 75 + row * 124
                x = [55 + i * 69 + rng.randrange(-6, 7) for i in range(8)]
                digits = [rng.randrange(1, 8) for _ in x]
                octaves = [0] * 8
                octaves[1 if row != 1 else 6] = 1
                octaves[4] = -1
                left, right = [(0, 3), (2, 5), (4, 7)][row]
                if row == 2:
                    octaves[right] = 2
                for i, digit in enumerate(digits):
                    pen.text((x[i], y), str(digit), fill=16, font=font, anchor='mm')
                    for n in range(abs(octaves[i])):
                        dot = y + (-23 - n * 7 if octaves[i] > 0 else 26 + n * 7)
                        pen.ellipse((x[i]-2, dot-2, x[i]+2, dot+2), fill=20)
                points = [(x[left] + (x[right] - x[left]) * i / 90,
                           y - 39 - 13 * 4 * (i / 90) * (1 - i / 90))
                          for i in range(91)]
                if page and row == 1:
                    pen.line(points[:41], fill=18, width=2)
                    pen.line(points[52:], fill=18, width=2)
                else:
                    pen.line(points, fill=18, width=2)
                bar = (x[3] + x[4]) // 2
                for bx in (bar, 590, 596):
                    pen.line((bx, y-13, bx, y+14), fill=20, width=2)
                tokens = [str(d) + ("'" * o if o >= 0 else ',' * -o)
                          for d, o in zip(digits, octaves)]
                tokens[left] = '(' + tokens[left]
                tokens[right] += ')'
                tokens.insert(4, '|')
                rows.append(' '.join(tokens) + ' ||')
            if scale < 1:
                image = image.resize(tuple(round(x * scale) for x in image.size), Image.Resampling.LANCZOS)
            if angle:
                image = image.rotate(angle, resample=Image.Resampling.BICUBIC, fillcolor=255)
            if style == 'compressed':
                image = image.filter(ImageFilter.GaussianBlur(.55))
            filename = f'{style}-{page + 1}.jpg'
            image.save(samples / filename, quality=quality)
            manifest.append({'file': filename, 'style': style, 'rows': rows,
                             'synthetic': True})
    (ROOT / 'manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')


if __name__ == '__main__':
    build()
