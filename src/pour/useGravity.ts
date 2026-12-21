import { useEffect, useState } from 'react';
import { Accelerometer } from 'expo-sensors';
import type { SharedValue } from 'react-native-reanimated';
import { gravityFromAccelerometer, Vector } from './gravity';

/**
 * Keep `gravity` pointing at the real-world floor. Returns false when there is
 * no motion sensor (e.g. a simulator), in which case the scene is drag-to-tip.
 */
export function useGravity(gravity: SharedValue<Vector>): boolean {
  const [available, setAvailable] = useState(true);

  useEffect(() => {
    let subscription: { remove: () => void } | undefined;
    let cancelled = false;
    Accelerometer.isAvailableAsync()
      .catch(() => false)
      .then((ok) => {
        if (cancelled) return;
        setAvailable(ok);
        if (!ok) return;
        Accelerometer.setUpdateInterval(16);
        subscription = Accelerometer.addListener(({ x, y }) => {
          gravity.value = gravityFromAccelerometer(x, y);
        });
      });
    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [gravity]);

  return available;
}
