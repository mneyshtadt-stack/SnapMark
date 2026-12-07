# Draws the SnapMark logo (direction B, "the S path": one pen line drawing an S between two drag
# handles, on a dark circle) into build/icon.ico. Usage: python scripts/make-icon.py
# Coordinates are in the design's 140-unit box; small sizes get a heavier line so the S stays clear.
from PIL import Image, ImageDraw
import os

INK, WHITE, ORANGE, BLUE = (20, 26, 34, 255), (255, 255, 255, 255), (240, 140, 0, 255), (91, 155, 255, 255)
SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]


def draw(size):
    ss = 8  # supersampling
    k = size * ss / 140
    small = size <= 32
    w = (17 if small else 12) * k  # line width
    dot = (13 if small else 9) * k
    img = Image.new('RGBA', (size * ss, size * ss), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((0, 0, size * ss - 1, size * ss - 1), fill=INK)
    P = lambda x, y: (x * k, y * k)

    def cap(x, y):
        cx, cy = P(x, y)
        d.ellipse((cx - w / 2, cy - w / 2, cx + w / 2, cy + w / 2), fill=WHITE)

    def line(x1, y1, x2, y2):
        d.line([P(x1, y1), P(x2, y2)], fill=WHITE, width=round(w))
        cap(x1, y1), cap(x2, y2)

    def arc(cx, cy, r, start, end):
        x0, y0 = P(cx - r, cy - r)
        x1, y1 = P(cx + r, cy + r)
        h = w / 2
        d.arc((x0 - h, y0 - h, x1 + h, y1 + h), start, end, fill=WHITE, width=round(w))

    # the S: top bar, left half-circle, middle bar, right half-circle, bottom bar (as the design's SVG path)
    line(96, 40, 58, 40)
    arc(58, 54, 14, 90, 270)
    line(58, 68, 82, 68)
    arc(82, 82, 14, 270, 90)
    line(82, 96, 44, 96)
    for (x, y), c in (((96, 40), ORANGE), ((44, 96), BLUE)):
        cx, cy = P(x, y)
        d.ellipse((cx - dot, cy - dot, cx + dot, cy + dot), fill=c)
    return img.resize((size, size), Image.LANCZOS)


if __name__ == '__main__':
    out = os.path.join(os.path.dirname(__file__), '..', 'build', 'icon.ico')
    imgs = [draw(s) for s in SIZES]
    imgs[-1].save(out, format='ICO', sizes=[(s, s) for s in SIZES], append_images=imgs[:-1])
    draw(256).save(os.path.join(os.path.dirname(__file__), '..', 'docs', 'logo.png'))  # README / GitHub
    for s, im in zip(SIZES, imgs):
        assert im.size == (s, s) and im.getpixel((s // 2, s // 2))[3] == 255  # centre is opaque ink
    print('wrote', os.path.normpath(out), SIZES)
