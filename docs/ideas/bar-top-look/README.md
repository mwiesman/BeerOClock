# Bar Top look

An idea for a future version, not built. The current cream look stays the default; this would be a second look you unlock and switch to in Settings.

![Home, recipes and cook timer in the Bar Top look](mock-up.jpg)

## What was liked
- **The branded wood badges.** Worth making for every pour style first, then the recipes. They could ship before, or without, the rest of this look.
- **The draining beer timer.** Already in the app, restyled for the cream look (`src/components/BeerTimer.tsx`).

## What to change
- The wood background looks fake, on the home screen most of all. Try a real photo of a bar top, or a plainer dark surface.
- The home screen layout: keep the current one.

![Badges](badges.jpg)

## Source
`source/glyphs.js` draws the food shapes, `source/tex.py` lights the wood, leather, paper and badges, and `source/mock.js` lays out the screens. They are sketches: run them in that order from one folder, with `assets/splash-icon.png` copied in as `clock.png` and a picture of the timer as `timer.png`.
