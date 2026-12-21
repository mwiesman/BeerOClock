import { Platform } from 'react-native';

export interface Vector { x: number; y: number }

/**
 * Turn a raw accelerometer reading into "which way is down" on the screen
 * (x right, y down, in g).
 *
 * iOS reports the direction gravity pulls; Android (and the web standard)
 * reports the push holding the phone up, which is the exact opposite. Miss
 * that and beer pours uphill on one of them.
 */
export function gravityFromAccelerometer(x: number, y: number, os: string = Platform.OS): Vector {
  return os === 'ios' ? { x, y: -y } : { x: -x, y };
}
