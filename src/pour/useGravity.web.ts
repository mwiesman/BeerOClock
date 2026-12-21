import { useEffect, useState } from 'react';
import type { SharedValue } from 'react-native-reanimated';
import { gravityFromAccelerometer, Vector } from './gravity';

/**
 * Browser version: expo-sensors only exposes orientation angles on web, so
 * read `devicemotion` directly. Until a real reading arrives (desktops never
 * send one, iOS asks permission first) the scene is drag-to-tip.
 */
export function useGravity(gravity: SharedValue<Vector>): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    // WebKit on iOS keeps the native iOS sign; everyone else follows the spec.
    const os = /iPad|iPhone|iPod/.test(navigator.userAgent) ? 'ios' : 'web';
    const onMotion = (event: DeviceMotionEvent) => {
      const a = event.accelerationIncludingGravity;
      if (!a || a.x === null || a.y === null) return;
      setAvailable(true);
      gravity.value = gravityFromAccelerometer(a.x / 9.81, a.y / 9.81, os);
    };
    window.addEventListener('devicemotion', onMotion);
    return () => window.removeEventListener('devicemotion', onMotion);
  }, [gravity]);

  return available;
}
