import { useEffect } from 'react';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

const TAG = 'beer-oclock-timer';

/** Keeps the screen on for as long as it is rendered, where the device allows it. */
export default function StayAwake() {
  useEffect(() => {
    activateKeepAwakeAsync(TAG).catch(() => {});
    return () => { Promise.resolve(deactivateKeepAwake(TAG)).catch(() => {}); };
  }, []);
  return null;
}
