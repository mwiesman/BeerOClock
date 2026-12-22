"""
Draws the layers of the cook timer: the icon's clock, with beer that can drain.

The app stacks them (src/components/BeerTimer.tsx): empty face, beer cut off at
the current level, foam floating on it, tick marks, then chrome and glass on top.

    python3 assets/source/timer.py       # rewrites assets/timer/
"""
from icon import *

HERE = OUT / 'timer'
EDGE = .61  # the face layers reach just under the chrome


def srgb_alpha(dark):
    """Colours are saved for the eye, not in linear light; make shadows match."""
    return 1 - (1 - dark) ** (1 / 2.2)


def crop(img, half_w, half_h):
    c = S // 4
    w, h = round(half_w * c), round(half_h * c)
    return img.crop((c - w, c - h, c + w, c + h))


def main():
    HERE.mkdir(exist_ok=True)
    ticks = np.zeros((S, S))
    for i in range(60): ticks = np.maximum(ticks, inside(tick(i)))

    empty = ramp([(-.6, '#2B1408'), (.6, '#6A3A18')], Y) * (1 + .03 * noise(6, 6, 3, 2))[..., None]
    crop(picture(mix(empty, color('#F3E2BC'), ticks)), EDGE, EDGE).save(HERE / 'empty.png', optimize=True)

    rng = np.random.default_rng(9)
    crop(picture(beer_body(rng, -.58, 420)), EDGE, EDGE).save(HERE / 'beer.png', optimize=True)
    crop(picture(np.ones((S, S, 3)) * color('#2A1307'), ticks), EDGE, EDGE).save(HERE / 'ticks.png', optimize=True)

    # Foam, centred on y = 0, with the shade it casts into the beer below.
    top = -.072 + .006 * np.sin(X * 11) + .003 * np.sin(X * 37)
    bottom = .062 + .010 * np.sin(X * 5) + .004 * np.sin(X * 17)
    m = inside(top - Y, 3) * inside(Y - bottom, 3)
    shade = srgb_alpha(.4 * np.exp(-np.clip(Y - bottom, 0, 1) / .02) * (Y > bottom)) * (1 - m)
    alpha = m + shade
    img = foam(rng, -.10, .085, 6500) * ((m / np.clip(alpha, 1e-6, None)) ** 2.2)[..., None]
    crop(picture(img, alpha), EDGE, .13).save(HERE / 'foam.png', optimize=True)

    # Chrome, its warm shadow on the page, and the glare and shade over the face.
    ring = inside(R - BEZEL, 2) * (1 - inside(R - FACE, 2))
    face = inside(R - FACE, 2)
    light = np.ones((S, S))
    for soft, drop, dark in ((44, 34, .40), (14, 12, .35), (5, 4, .3)):
        light *= 1 - dark * down(blur(inside(R - BEZEL, 2), soft), drop)
    glare = crystal(.13, .02)
    over = 1 - (1 - srgb_alpha(rim_shade())) * (1 - glare)
    alpha = ring + face * over + (1 - ring - face).clip(0) * srgb_alpha(1 - light)
    img = mix(np.ones((S, S, 3)) * color('#451A03') * (1 - face)[..., None], chrome(), ring)
    img += (face * (glare / np.clip(over, 1e-6, None)) ** 2.2)[..., None] * (1 - ring)[..., None]
    picture(img, np.clip(alpha, 0, 1)).save(HERE / 'rim.png', optimize=True)


if __name__ == '__main__':
    main()
