"""
Draws the app icon and everything made from it: a clock full of beer, on leather.

It is built the way old iPhone icons looked: real surfaces (height maps) lit by
one light overhead, so highlights and shadows are worked out, not painted on.

    pip install numpy scipy pillow
    python3 assets/source/icon.py        # rewrites the images in assets/
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import gaussian_filter as blur, map_coordinates
from scipy.spatial import cKDTree

OUT = Path(__file__).resolve().parent.parent
S = 2048  # drawn at twice the size, then halved
PX = 2 / S
axis = (np.arange(S) + .5) / S * 2 - 1
X, Y = np.meshgrid(axis, axis)  # -1 to 1, y grows downwards
R = np.hypot(X, Y)

FACE, BEZEL = .60, .755  # radii
HOUR, MINUTE, SECOND = 150, 0, 222  # degrees: five o'clock, naturally

LIGHT = np.array([-.22, -.78, .62]); LIGHT /= np.linalg.norm(LIGHT)
HALF = LIGHT + [0, 0, 1]; HALF /= np.linalg.norm(HALF)


# ---- Colour and shape helpers. Colours are in linear light until saved. ----

def color(h): return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]) ** 2.2
def smooth(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def inside(distance, width=1.5): return np.clip(.5 - distance / (width * PX), 0, 1)
def mix(a, b, m): return a * (1 - m[..., None]) + b * m[..., None]
def bump(x, at, width): return np.exp(-((x - at) / width) ** 2)
def down(a, px): return np.roll(a, px, 0)
def polar(deg, r): a = np.radians(deg); return np.sin(a) * r, -np.cos(a) * r


def ramp(stops, t):
    cols = np.array([color(c) for _, c in stops])
    return np.stack([np.interp(t, [s for s, _ in stops], cols[:, i]) for i in range(3)], -1)


def noise(sx, sy, octaves, seed):
    rng, out, amp = np.random.default_rng(seed), np.zeros((S, S)), 1.
    for o in range(octaves):
        ny, nx = max(4, int(sy * 2 ** o)), max(4, int(sx * 2 ** o))
        grid = np.meshgrid(np.linspace(1, ny + 1, S), np.linspace(1, nx + 1, S), indexing='ij')
        out += amp * map_coordinates(rng.standard_normal((ny + 3, nx + 3)), grid, order=3, mode='nearest')
        amp *= .5
    return out / out.std()


def bar(x0, y0, x1, y1, w0, w1):
    """Distance to a tapered, round-ended bar."""
    dx, dy = x1 - x0, y1 - y0
    t = np.clip(((X - x0) * dx + (Y - y0) * dy) / (dx * dx + dy * dy), 0, 1)
    return np.hypot(X - x0 - t * dx, Y - y0 - t * dy) - (w0 + (w1 - w0) * t)


def window(x, y, r):
    """Just the pixels around a small round thing."""
    lo = lambda v: max(int((v - r + 1) / PX) - 2, 0)
    hi = lambda v: int((v + r + 1) / PX) + 2
    return slice(lo(y), hi(y)), slice(lo(x), hi(x))


# ---- Light ----

def normals(height):
    gy, gx = np.gradient(height, PX)
    n = np.stack([-gx, -gy, np.ones_like(height)], -1)
    return n / np.linalg.norm(n, axis=-1, keepdims=True)


def matte(n): return np.clip(n @ LIGHT, 0, 1)
def shine(n, tight): return np.clip(n @ HALF, 0, 1) ** tight


def polished(n):
    """What chrome sees: a dark floor, a bright horizon and a big soft light overhead."""
    up, side = -2 * n[..., 2] * n[..., 1], 2 * n[..., 2] * n[..., 0]
    seen = np.interp(up, [-1, -.55, -.2, -.03, .04, .3, .62, .8, 1], [.10, .05, .16, .34, .95, .42, .62, 1.25, .8])
    return seen * (1 + .12 * side)


# ---- Materials ----

def leather(stitched):
    pores = np.random.default_rng(4).uniform(-1.05, 1.05, (17000, 2))
    at = np.stack([X + .008 * noise(40, 40, 2, 1), Y + .008 * noise(40, 40, 2, 2)], -1)
    d, _ = cKDTree(pores).query(at.reshape(-1, 2), k=2, workers=-1)
    crease = (d[:, 1] - d[:, 0]).reshape(S, S)
    height = .0042 * smooth(0, .013, crease) + .0045 * noise(9, 9, 3, 5)
    seam = (abs(X) ** 6 + abs(Y) ** 6) ** (1 / 6) - .905
    if stitched: height -= .02 * bump(seam, 0, .012)
    n = normals(blur(height, 1.6))
    hide = ramp([(0, '#3A1709'), (.5, '#6B3214'), (1, '#8A4A20')], np.clip(.5 + .16 * noise(3, 3, 4, 7), 0, 1))
    img = hide * (.18 + 1.05 * matte(n))[..., None] * (.72 + .28 * smooth(0, .011, crease))[..., None]
    img += (shine(n, 22) * .10)[..., None]
    img *= np.interp(Y, [-1, 0, 1], [1.45, 1, .55])[..., None]
    if not stitched: return img

    along = np.where(abs(X) > abs(Y), Y, X)
    gap = np.clip(abs((along * 17) % 1 - .5) - .27, 0, 1) / 17
    d = np.hypot(gap, seam) - .0105
    thread = inside(d) * (np.minimum(abs(X), abs(Y)) < .80)
    img *= (1 - .6 * down(blur(thread, 5), 6))[..., None]
    n = normals(np.sqrt(np.clip(.011 ** 2 - np.clip(d + .0105, 0, .011) ** 2, 0, None)))
    twist = .75 + .25 * np.sin(along * 119 + seam * 300)
    return mix(img, color('#E2BE82') * ((.25 + .9 * matte(n)) * twist)[..., None], thread)


def chrome():
    t = np.clip((R - FACE) / (BEZEL - FACE), 0, 1)
    height = .10 * np.sqrt(np.clip(1 - (2 * t - 1) ** 2, 0, None)) ** .9 - .010 * bump(t, .2, .03)
    n = normals(blur(height, 1.5))
    return np.array([.98, .99, 1.03]) * polished(n)[..., None] * 1.05 + (shine(n, 120) * .8)[..., None]


def beer_body(rng, top=-.1, bubbles=230):
    """Beer from edge to edge of the face, with bubbles from `top` down."""
    img = ramp([(-.6, '#FFCB45'), (-.1, '#F9A91C'), (.25, '#E07F0C'), (.6, '#9A4304')], Y)
    img = img * (1.12 - .4125 * (X / .6) ** 2)[..., None]
    img += color('#FFD877') * (np.exp(-((X / .3) ** 2 + ((Y - .25) / .3) ** 2)) * .35)[..., None]
    for _ in range(bubbles):
        x, y = rng.uniform(-.56, .56), rng.uniform(top, .58)
        if np.hypot(x, y) >= .57: continue
        r = rng.uniform(.0035, .012) * (1.5 if rng.random() < .1 else 1)
        w = window(x, y, r)
        dx, dy = (X[w] - x) / r, (Y[w] - y) / r
        q = np.hypot(dx, dy)
        m = np.clip((1 - q) * r / PX / 1.3, 0, 1)
        rim = smooth(.62, 1, q) * (.3 + .7 * smooth(-.6, .9, dy))
        glint = np.exp(-((dx + .32) ** 2 + (dy + .42) ** 2) / .035)
        img[w] *= (1 - .22 * m * smooth(.4, 1, q) * (dy < 0))[..., None]
        img[w] += (m * (rim * .55 + glint * 1.1))[..., None] * np.array([1, .9, .62])
    return img


def foam(rng, top, bottom, count=15000):
    """A head of foam between two heights, with beer glowing through its underside."""
    froth = np.zeros((S, S))
    for _ in range(count):
        x, y = rng.uniform(-.63, .63), rng.uniform(top, bottom)
        r = rng.uniform(.0035, .0095) * (1.35 if y > bottom - .07 else 1)
        w = window(x, y, r)
        froth[w] = np.maximum(froth[w], np.sqrt(np.clip(r * r - (X[w] - x) ** 2 - (Y[w] - y) ** 2, 0, None)))
    n = normals(blur(froth, 1.2) * .62)
    img = color('#FFF6E0') * (.66 + .46 * matte(n))[..., None] * (.86 + .14 * smooth(0, .008, froth))[..., None]
    return mix(img, img * color('#F0B95A') * 1.5, smooth(bottom - .12, bottom, Y) * .75)


def beer():
    rng = np.random.default_rng(9)
    level = -.14 + .012 * np.sin(X * 5) + .004 * np.sin(X * 17)
    img = beer_body(rng)
    img = mix(img, foam(rng, -.63, -.12), inside(Y - level, 3))
    return img * (1 - .4 * np.exp(-np.clip(Y - level, 0, 1) / .02) * (Y > level))[..., None]


def tick(i):
    start, w = (.485, .0125) if i % 15 == 0 else (.505, .0085) if i % 5 == 0 else (.548, .0028)
    return bar(*polar(i * 6, start), *polar(i * 6, .565), w, w)


HANDS = [  # angle, tail, length, thickness, tip
    (HOUR, .13, .50, .040, .026), (MINUTE, .15, .78, .034, .020), (SECOND, .2, .8, .0095, .0075),
]


def hand(which, k=.62, fatter=1.):
    a, tail, length, w0, w1 = HANDS[which]
    d = bar(*polar(a + 180, tail * k), *polar(a, length * k), w0 * k * fatter, w1 * k * fatter)
    return np.minimum(d, R - .055 * k) if which == 2 else d


def draw_hands(img, k=.62):
    for i in range(3):
        d, drop = hand(i), int((.020 + .010 * i) * S / 2 * k)
        m = inside(d)
        shadow = np.roll(down(blur(m, 9 + 5 * i), drop), drop // 4, 1)
        img = img * (1 - .55 * shadow[..., None])
        n = normals(blur(np.clip(-d, 0, .014 * k), 1.2) * 1.5)
        body = color('#C01B10' if i == 2 else '#170C06') * (.55 + .9 * matte(n))[..., None]
        body += (.132 * polished(n) * (.5 if i == 2 else .35) + shine(n, 60) * .5)[..., None]
        img = mix(img, body, m)
    pin = .036 * k
    n, m = normals(np.sqrt(np.clip(pin * pin - R * R, 0, None))), inside(R - pin)
    img = img * (1 - .4 * blur(m, 8)[..., None])
    return mix(img, color('#E9C46A') * (polished(n) * 1.1 + .08)[..., None], m)


def rim_shade():
    """The bezel's shadow, falling on the face."""
    wall = 1 - inside(R - FACE, 2)
    return np.clip(down(blur(wall, 34), 46) * .75 + down(blur(wall, 8), 8) * .35, 0, .9)


def crystal(top, bottom):
    """Light catching the domed glass."""
    shape = np.clip(inside(R - .585, 2) * inside(.70 - np.hypot(X * .92, Y - .40), 2), 0, 1)
    return shape * np.interp(Y, [-.6, -.15], [top, bottom])


def clock():
    """The clock by itself, its outline, and how much light its shadow lets through."""
    face = beer()
    for i in range(60):
        m = inside(tick(i))
        face = mix(face + (down(m, 3) * .18 * (1 - m))[..., None], color('#2A1307'), m)
    face = draw_hands(face)
    glass, shade, glare = inside(R - FACE, 2), rim_shade(), crystal(.34, .03)
    img = mix(chrome(), face, glass) * (1 - shade * glass)[..., None]
    img = 1 - (1 - img) * (1 - glare[..., None])
    outline, light = inside(R - BEZEL, 2), np.ones((S, S))
    for soft, drop, dark in ((60, 60, .6), (18, 20, .6), (6, 5, .5)): light *= 1 - dark * down(blur(outline, soft), drop)
    return img, outline, light


def gloss(img, strength):
    """The curved shine every home screen icon wore until 2013."""
    a = (inside(np.hypot(X, Y + 2.62) - 2.62, 2) * np.interp(Y, [-1, -.1, .1], [.40, .13, .10]) * strength)[..., None]
    img = img * (1 + 1.15 * a) + .30 * a
    return (img + .35 * bump(Y, -1, .006)[..., None]) * (1 - .35 * bump(Y, 1, .006))[..., None]


# ---- Export ----

def picture(img, alpha=None):
    img = np.clip(img, 0, None)
    img = np.where(img > .8, .8 + .2 * np.tanh((img - .8) / .2), img)
    half = lambda a: a.reshape(S // 2, 2, S // 2, 2, -1).mean((1, 3))
    rgb = np.clip(half(img), 0, 1) ** (1 / 2.2)
    if alpha is None: return Image.fromarray((rgb * 255 + .5).astype('uint8'))
    return Image.fromarray((np.concatenate([rgb, np.clip(half(alpha), 0, 1)], -1) * 255 + .5).astype('uint8'), 'RGBA')


def placed(img, scale, size=1024):
    """Shrink a picture towards the middle of a transparent square."""
    s = round(size * scale)
    canvas = Image.new('RGBA', (size, size))
    canvas.paste(img.resize((s, s), Image.LANCZOS), ((size - s) // 2,) * 2)
    return canvas


def silhouette():
    """One colour only: a ring, half full, with the hands cut out of the beer."""
    ring = inside(abs(R - .70) - .075)
    full = inside(R - .555) * inside(-.10 - Y)
    hands = np.maximum(inside(hand(0, fatter=1.5)), inside(hand(1, fatter=1.6)))
    gap = np.maximum(inside(hand(0, fatter=1.5) - .022), inside(hand(1, fatter=1.6) - .022))
    shape = np.maximum(ring, full * (1 - gap))
    return picture(np.ones((S, S, 3)), np.maximum(shape, hands * inside(Y + .10)))


def main():
    img, outline, light = clock()
    icon = picture(gloss(mix(leather(True) * light[..., None], img, outline), .55))
    icon.save(OUT / 'icon.png', optimize=True)
    picture(leather(False)).save(OUT / 'android-icon-background.png', optimize=True)

    # Clock on nothing, with its shadow as see-through black.
    alpha = outline + (1 - outline) * (1 - light ** (1 / 2.2))
    alone = picture(img * (outline / np.clip(alpha, 1e-6, None))[..., None] ** 2.2, alpha)
    placed(alone, .70).save(OUT / 'android-icon-foreground.png', optimize=True)
    alone.save(OUT / 'splash-icon.png', optimize=True)

    flat = silhouette()
    placed(flat, .70).save(OUT / 'android-icon-monochrome.png', optimize=True)
    placed(flat, 1.18, 384).resize((96, 96), Image.LANCZOS).save(OUT / 'notification-icon.png')

    small = icon.convert('RGBA')
    corners = Image.new('L', small.size)
    ImageDraw.Draw(corners).rounded_rectangle((0, 0, 1023, 1023), 180, fill=255)
    small.putalpha(corners)
    small.resize((48, 48), Image.LANCZOS).save(OUT / 'favicon.png')


if __name__ == '__main__':
    main()
