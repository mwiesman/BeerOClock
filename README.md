# Beer O'Clock

**Cooking time, measured in Cold Ones.**

Beer O'Clock is a cross-platform mobile app that translates cooking times into "Cold Ones" — your personal beer-drinking time unit. Time yourself drinking a beer, and every recipe tells you exactly how many beers that cook takes.

*"That brisket? That's about 45 Cold Ones."*

> For Jim O. and my father

---

## Features

- **"Pour One Out" Splash** — iBeer-style pour driven by a real (if tiny) fluid simulation. The beer stays level with the actual horizon, sloshes, foams and fizzes, and only leaves the glass once it is standing over the lip.
- **Glass Styles** — Choose pint glass, frosty mug, bottle, or can (or let it randomize each time)
- **Pour Styles** — Seven ways to draw the same beer: Classic, Back Bar (unlocks after your first pour) and five secret ones to discover. Settings gives hints
- **Time a Cold One** — Stopwatch or manual entry to calibrate your personal Cold One unit
- **Recipe Library** — 10 built-in grilling recipes with cook times shown in minutes and Cold Ones
- **Step-by-Step Cook Timer** — Guided cooking, with a clock full of beer that drains as each step runs down
- **Notifications** — The phone tells you when a step is done, even locked, and a cook in progress survives the app being shut down
- **Cold One Reminders** — A nudge every time a Cold One goes by while cooking (carries across recipe steps, so the count never resets mid-cook)
- **Skeuomorphic Design** — iPod Touch era aesthetic with glossy gradient buttons, embossed cards, warm textures, and custom recipe icons (no emoji in UI)
- **Settings** — Glass and pour style pickers, reminders toggle, Pour One Out shortcut, recalibrate

## Tech Stack

- **React Native** with **Expo SDK 54** (managed workflow)
- **Expo Router** v6 for file-based navigation
- **TypeScript** throughout
- **AsyncStorage** for local data persistence
- **expo-sensors** for accelerometer (pour animation)
- **React Native Skia** + **Reanimated** for the pour scene (GPU-drawn, runs on the UI thread; both are included in Expo Go)
- **expo-notifications** for cook timer alerts (scheduled on the phone, no server) and **expo-keep-awake** for short steps
- **expo-linear-gradient** for skeuomorphic gradients
- **Jest 29** + **jest-expo** + **React Native Testing Library** for testing

## Getting Started

### Prerequisites

- **Node.js** 18+ (`node --version`)
- **pnpm** (`npm install -g pnpm`)
- **Expo Go** app on your phone ([iOS](https://apps.apple.com/app/expo-go/id982107779) / [Android](https://play.google.com/store/apps/details?id=host.exp.exponent))

### Install

```bash
git clone <repo-url>
cd BeerOClock
pnpm install
```

### Run

```bash
# Start with tunnel (recommended — works across any network)
pnpm start

# Start on LAN only (phone and Mac must be on same Wi-Fi)
pnpm start:lan

# Target a specific platform
pnpm run ios
pnpm run android
pnpm run web

# Run tests
pnpm test              # logic and components, in seconds
pnpm test:watch
pnpm test:e2e          # the whole app in a real browser, about 90 seconds
                       # (first time: pnpm exec playwright install chromium)

# Type check
pnpm exec tsc --noEmit
```

To let people try it from a link, `scripts/share-page.py` packs the web version into a self-contained folder. Browsers get no notifications, and drag to pour where tilt isn't available.

Scan the QR code with Expo Go (Android) or the Camera app (iOS).

### Troubleshooting

| Problem | Fix |
|---------|-----|
| "Project is incompatible with this version of Expo Go" | Update Expo Go from the App Store / Play Store. This app uses SDK 54. |
| Timeout connecting to dev server | Use `pnpm start` (tunnel mode) instead of LAN mode |
| Port 8081 already in use | Kill the process: `lsof -ti:8081 \| xargs kill -9` |

## Project Structure

```
app/                          # Screens (Expo Router file-based routing)
  _layout.tsx                 # Root navigation layout & header config
  index.tsx                   # "Pour One Out" splash (accelerometer pour)
  home.tsx                    # Home screen — Cold One status, navigation
  timer.tsx                   # Beer timing / calibration (stopwatch + manual)
  recipes.tsx                 # Recipe list with Cold One conversions
  recipe/[id].tsx             # Recipe detail with steps
  cook-timer.tsx              # Active cooking timer with step progression
  settings.tsx                # Glass style, reminders, dedication

src/
  components/                 # Reusable UI components
    Button.tsx                # Glossy gradient button (5 variants)
    Card.tsx                  # Embossed card (raised/inset/dark)
    ScreenBackground.tsx      # Textured cream background wrapper
    GlossyIcon.tsx            # iPod Touch-style icon container
    SectionHeader.tsx         # Styled section headers
    BeerTimer.tsx             # The draining beer clock (art from assets/source/timer.py)
    icons/RecipeIcons.tsx     # 10 custom recipe icons (no emoji)
  pour/                       # The "Pour One Out" scene
    containers.ts             # Shapes and pour behaviour of each vessel
    simulation.ts             # Beer physics: level, slosh, waves, flow, foam, bubbles
    draw.ts                   # Skia helpers shared by every style
    render.ts                 # The Classic and Back Bar drawing
    styles/                   # Cartoon, 8-bit, chalkboard, neon and space age, plus the switch between styles
    PourScene.tsx             # Ties sensor, simulation and canvas together
    gravity.ts, useGravity.ts # Accelerometer to "which way is down" (iOS and Android signs differ)
    index.web.tsx             # Loads Skia's WebAssembly before the scene on web
  data/
    recipes.ts                # 10 built-in grilling recipes
    pourStyles.ts             # Pour style names, hints and title colors
    __tests__/recipes.test.ts # Recipe data integrity tests
  utils/
    storage.ts                # AsyncStorage helpers, formatting, Cold One math
    cook.ts                   # Cook timer logic, alert schedule and saved cook (no UI)
    cookAlerts.ts             # Hands those alerts to the phone
    pourStyles.ts             # Unlock rules, pour count and chosen style
  theme.ts                    # Colors, shadows, gradients, spacing, typography
```

## How It Works

1. **Pour One Out** — The app opens with a glass filling up. Tilt your phone to pour it out (or skip). Without a motion sensor (simulator, web) drag sideways instead.
2. **Calibrate** — Drink a beer and time it, or enter your time manually. This sets your Cold One unit.
3. **Browse** — Check out grilling recipes. Each shows cook time in both minutes and Cold Ones.
4. **Grill** — Tap "Start Grilling" on any recipe for a step-by-step guided timer.
5. **Keep time** — Cold One reminders carry across steps. If step 1 is 4 min and your Cold One is 5 min, you'll get reminded 1 min into step 2. Lock the phone if you like: it notifies you when each step is done.

## Pour Style Unlocks (spoilers)

| Style | How to unlock it |
|-------|------------------|
| Classic | Always available, and the default |
| Back Bar | Pour one out |
| Cartoon | Tap the glass 10 times on the pour screen (it changes on the spot) |
| 8-Bit | Pour out 8 beers |
| Chalkboard | Finish cooking a recipe worth 5 or more of your Cold Ones |
| Neon Sign | Pour one out between midnight and 5am |
| Space Age | Hold the glass upside down on the pour screen |

Skipped pours don't count. The numbers live at the top of `src/utils/pourStyles.ts`.

## Design System

The app uses a **skeuomorphic craft** aesthetic inspired by iPod Touch era iOS — textured, tactile, warm depth. Every surface has physicality.

- Glossy gradient buttons with pressed states
- Embossed cards with warm brown-tinted shadows
- Textured cream backgrounds
- Custom View-based recipe icons (no emoji in UI)
- Warm amber/brown palette inspired by craft beer labels

Full design system rules are documented in `CLAUDE.md`.

## Art & Assets

A clock full of beer, on stitched leather. `assets/source/icon.py` draws all of these; change it there and run it again (about a minute; needs Python with numpy, scipy and pillow):

- `assets/icon.png` — App icon (1024x1024)
- `assets/android-icon-*.png` — Android adaptive icon layers (foreground, background, monochrome)
- `assets/notification-icon.png` — Android status bar icon (white on transparent)
- `assets/splash-icon.png` — Splash screen graphic
- `assets/favicon.png` — Web favicon

## Roadmap

### v1.0 — Publish-Ready
- [x] Fix pour liquid physics (fill-level-dependent tilt scaling, foam tracking)
- [x] Fix container shape artifacts (bottle shoulder taper, can rim gaps)
- [x] Fix pour stream (outward arc + taper from rim)
- [x] Add "Buy Me a Cold One" tip jar in Settings (IAP: $1.99 / $4.99 / $9.99)
- [x] Configure EAS Build (`eas.json`, app icon, splash, metadata)
- [x] Create privacy policy + store listing docs
- [x] Rebuild the pour as a physics simulation rendered with Skia
- [x] Unlockable pour styles
- [ ] Test the new pour on device (feel, frame rate, both platforms)
- [x] Cook timer notifications, resume after the app is shut down, no accidental exits
- [x] Real app icon, splash and notification artwork
- [ ] Test notifications on device (locked phone, long step, app swiped away)
- [ ] Put the web version on GitHub Pages for family to try, with tilt (mid to late January)
- [ ] Install `react-native-iap` and replace purchase stub (requires EAS build). The tip jar stays hidden until `isIAPAvailable()` returns true
- [ ] Create tip products in Google Play Console (`tip_cold_one`, `tip_six_pack`, `tip_case`)
- [ ] Replace placeholder contact email in privacy policy
- [ ] Capture screenshots for store listings
- [ ] Set up Google Play Console ($25) and submit build
- [ ] Verify/renew Apple Developer account, submit to App Store

### v1.1 — First Update
- [ ] Custom recipe creation (add/edit/delete user recipes)
- [ ] Sound effects (`expo-av`: pour, crack open, timer ding)
- [ ] Haptic feedback (`expo-haptics`: button presses, timer alerts)

### v1.2+ — Growth & Monetization
- [ ] Expand to 20-25 built-in recipes with category filtering
- [ ] "Bar Top" look for the whole app: wood, leather and paper, as an unlockable alternative to the current one ([mock-ups](docs/ideas/bar-top-look/README.md))
- [ ] Wood-branded badges: one for each pour style in Settings, then the recipes
- [ ] "Beer O'Clock Pro" cosmetic IAP: custom container skins, themes, pour sounds
- [ ] Dark mode (system preference + manual toggle)
- [ ] Ads (AdMob or direct brewery sponsorship, only if 10k+ MAU)
- [ ] Expo SDK 55 upgrade

### Future Ideas
- [ ] Cold One history / stats tracking
- [ ] Share your Cold One time (social card image)
- [ ] Smart grill / thermometer integration
- [ ] User accounts & cloud sync

### Tests
- [x] Component tests with React Native Testing Library
- [x] Cook timer logic tests
- [x] Whole-app browser tests: pouring, unlocking, timing, cooking, settings (`e2e/`)
- [ ] Run them on GitHub for every push
- [ ] Notifications, real tilt and frame rate can only be checked on a phone

## Development Notes

- Always use **pnpm** (not npm or yarn)
- Default `pnpm start` uses **tunnel mode** — required because local network connection to Expo Go times out on this setup
- Expo SDK **54** is required to match the currently installed version of Expo Go

## License

MIT
