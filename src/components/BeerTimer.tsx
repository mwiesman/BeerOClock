import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { emboss, gradients, shadows } from '../theme';

const EMPTY = require('../../assets/timer/empty.png');
const BEER = require('../../assets/timer/beer.png');
const FOAM = require('../../assets/timer/foam.png');
const TICKS = require('../../assets/timer/ticks.png');
const RIM = require('../../assets/timer/rim.png');

// Proportions of the artwork (assets/source/timer.py), as shares of the bezel's
// width. The face reaches a touch under the chrome, so no gap can show.
const BEZEL = 0.755;
const RIM_SIZE = 1 / BEZEL;
const FACE = 0.61 / BEZEL;
const FOAM_HEIGHT = 0.13 / BEZEL;
/** The foam image has clear space above and below; this is the foam itself. */
const HEAD = 0.134 / 2 / BEZEL;
/** Glass left above a full pour. */
const HEADROOM = 0.06;
/** The foam sinks away with this much time to go. */
const LAST_DROPS = 0.04;

/**
 * How high the beer stands in a round glass holding this share of its volume.
 * Going by volume keeps the last few minutes visible in the narrow bottom.
 */
function depth(share: number): number {
  const s = Math.max(0, Math.min(1, share));
  return 0.5 - Math.sin(Math.asin(1 - 2 * s) / 3);
}

interface BeerTimerProps {
  /** How much time is left, 1 (full) to 0 (empty). */
  left: number;
  /** Width of the dial. */
  size: number;
  time: string;
}

/** The icon's clock as a kitchen timer: the beer drains as time runs down. */
export default function BeerTimer({ left, size, time }: BeerTimerProps) {
  const face = size * FACE;
  const head = size * HEAD;
  // Measured down the face. The beer itself, under the foam, is what tells the time.
  const surface = face - depth(left) * (face * (1 - HEADROOM) - head);
  const foamTop = surface - head + head * (1 - Math.min(1, left / LAST_DROPS));
  const beerTop = foamTop + head / 2;
  const rim = size * RIM_SIZE;

  // Layers stay put behind a sliding edge: the level drops, the beer doesn't.
  const below = (top: number, source: ImageSourcePropType) => (
    <View style={[styles.window, { top, height: Math.max(0, face - top) }]}>
      <Image source={source} style={{ position: 'absolute', top: -top, width: face, height: face }} />
    </View>
  );

  return (
    <View style={styles.timer}>
      <View
        style={{ width: size, height: size }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <View style={[styles.face, { width: face, height: face, borderRadius: face / 2, margin: (size - face) / 2 }]}>
          <Image source={EMPTY} style={{ width: face, height: face }} />
          {below(beerTop, BEER)}
          <Image
            source={FOAM}
            style={{
              position: 'absolute',
              top: beerTop - (size * FOAM_HEIGHT) / 2,
              width: face,
              height: size * FOAM_HEIGHT,
            }}
          />
          {below(foamTop, TICKS)}
        </View>
        <Image source={RIM} style={[styles.rim, { width: rim, height: rim, top: (size - rim) / 2, left: (size - rim) / 2 }]} />
      </View>

      <LinearGradient colors={gradients.chrome as [string, string, ...string[]]} style={[styles.frame, emboss.raised, shadows.md]}>
        <LinearGradient colors={gradients.display as [string, string]} style={styles.display}>
          <Text style={styles.time} accessibilityRole="timer">{time}</Text>
          <View style={styles.glare} pointerEvents="none" />
        </LinearGradient>
      </LinearGradient>
    </View>
  );
}

const styles = StyleSheet.create({
  timer: {
    alignItems: 'center',
  },
  face: {
    overflow: 'hidden',
  },
  window: {
    position: 'absolute',
    left: 0,
    right: 0,
    overflow: 'hidden',
  },
  rim: {
    position: 'absolute',
  },
  frame: {
    marginTop: 18,
    borderRadius: 10,
    padding: 5,
  },
  display: {
    borderRadius: 6,
    overflow: 'hidden',
    paddingHorizontal: 22,
    paddingVertical: 4,
    minWidth: 210,
    alignItems: 'center',
  },
  time: {
    fontSize: 42,
    lineHeight: 52,
    fontWeight: 'bold',
    color: '#FFC24A',
    fontVariant: ['tabular-nums'],
    textShadowColor: 'rgba(255,150,20,0.55)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 8,
  },
  glare: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '50%',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
});
