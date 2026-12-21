import { gravityFromAccelerometer } from '../gravity';

// The same pose reads with opposite signs on the two platforms.
test.each([
  ['upright', { x: 0, y: -1 }, { x: 0, y: 1 }],
  ['right edge down', { x: 1, y: 0 }, { x: 1, y: 0 }],
  ['left edge down', { x: -1, y: 0 }, { x: -1, y: 0 }],
])('%s means the same thing on iOS and Android', (_, ios, expected) => {
  const onIos = gravityFromAccelerometer(ios.x, ios.y, 'ios');
  const onAndroid = gravityFromAccelerometer(-ios.x, -ios.y, 'android');
  for (const g of [onIos, onAndroid]) {
    expect(g.x).toBeCloseTo(expected.x);
    expect(g.y).toBeCloseTo(expected.y);
  }
});
