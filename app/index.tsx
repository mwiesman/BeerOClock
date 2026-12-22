import { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Button from '../src/components/Button';
import PourScene from '../src/pour';
import type { PourStatus } from '../src/pour/PourScene';
import { PourStyle, pourStyleInfo } from '../src/data/pourStyles';
import { ALL_CONTAINERS, ContainerType } from '../src/pour/containers';
import { fontSize, spacing } from '../src/theme';
import {
  choosePourStyle, getPourProgress, getPourStyle, KNOCKS_FOR_CARTOON, recordFlip, recordKnocks, recordPour,
} from '../src/utils/pourStyles';
import { loadCook } from '../src/utils/cook';
import { getGlassStyle } from '../src/utils/storage';

interface Setup { container: ContainerType; style: PourStyle; poured: number }

const LINGER_MS = 1800;
const LINGER_UNLOCK_MS = 4000; // long enough to read what you won

async function loadSetup(): Promise<Setup> {
  const surprise = ALL_CONTAINERS[Math.floor(Math.random() * ALL_CONTAINERS.length)];
  // The show goes on with defaults if anything can't be read.
  const [glass, preference, progress] = await Promise.all([
    getGlassStyle().catch(() => 'random' as const),
    getPourStyle().catch(() => 'classic' as const),
    getPourProgress().catch(() => ({ poured: 0, unlocked: ['classic' as const] })),
  ]);
  return {
    container: glass === 'random' ? surprise : glass,
    style: choosePourStyle(preference, progress.unlocked),
    poured: progress.poured,
  };
}

function message({ phase, stalled, dragToTip }: PourStatus, container: ContainerType | null): string {
  switch (phase) {
    case 'filling':
      return container === 'bottle' || container === 'can' ? 'Cracking one open...' : 'Pouring...';
    case 'done':
      return 'One poured out. Cheers.';
    default:
      if (stalled) return 'Keep tipping, there\'s more in there';
      if (phase === 'pouring') return 'Pouring one out...';
      return dragToTip ? 'Drag sideways to pour one out' : 'Tilt your phone to pour one out';
  }
}

export default function PourScreen() {
  const router = useRouter();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [unlocked, setUnlocked] = useState<PourStyle[]>([]);
  const knocks = useRef(0);
  const [status, setStatus] = useState<PourStatus>({ phase: 'filling', stalled: false, dragToTip: false });

  useEffect(() => {
    // Something is still on the grill: skip the show and go straight back to it.
    loadCook().catch(() => null).then((cook) => {
      if (!cook) { loadSetup().then(setSetup); return; }
      router.replace('/home');
      router.push({ pathname: '/cook-timer', params: { recipeId: cook.recipeId, resume: '1' } });
    });
  }, [router]);

  const announce = useCallback((earned: PourStyle[]) => {
    if (earned.length) setUnlocked((prev) => [...prev, ...earned]);
  }, []);

  const done = status.phase === 'done';
  const [counted, setCounted] = useState(false);
  useEffect(() => {
    if (!done) return;
    recordPour().then(announce).catch(() => {}).finally(() => setCounted(true));
  }, [done, announce]);

  const lingering = unlocked.length ? LINGER_UNLOCK_MS : LINGER_MS;
  useEffect(() => {
    if (!counted) return;
    const timer = setTimeout(() => router.replace('/home'), lingering);
    return () => clearTimeout(timer);
  }, [counted, lingering, router]);

  // Knock enough times and the glass wakes up.
  const onKnock = useCallback(() => {
    knocks.current += 1;
    if (knocks.current !== KNOCKS_FOR_CARTOON) return;
    setSetup((prev) => prev && { ...prev, style: 'cartoon' });
    recordKnocks().then(announce).catch(() => {});
  }, [announce]);

  const onFlip = useCallback(() => {
    recordFlip().then(announce).catch(() => {});
  }, [announce]);

  const onStatus = useCallback((next: PourStatus) => setStatus(next), []);

  const { title } = pourStyleInfo(setup?.style ?? 'classic');
  const lettering = { color: title.color, textShadowColor: title.shadow };

  return (
    <View style={styles.container}>
      {setup && <PourScene {...setup} onStatus={onStatus} onKnock={onKnock} onFlip={onFlip} />}
      <View style={styles.top} pointerEvents="none">
        <Text style={[styles.topText, lettering]}>{message(status, setup?.container ?? null)}</Text>
        {unlocked.length > 0 && (
          <Text style={[styles.unlockText, lettering]}>
            {`Unlocked: ${unlocked.map((id) => pourStyleInfo(id).name).join(' and ')}. Find ${unlocked.length > 1 ? 'them' : 'it'} in Settings.`}
          </Text>
        )}
      </View>
      <Button
        title="Skip"
        variant="secondary"
        onPress={() => router.replace('/home')}
        style={styles.skipButton}
        textStyle={styles.skipText}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#2D1200',
    overflow: 'hidden',
  },
  top: {
    position: 'absolute',
    top: '10%',
    left: spacing.lg,
    right: spacing.lg,
  },
  topText: {
    fontSize: fontSize.xl,
    fontWeight: 'bold',
    textAlign: 'center',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
  },
  unlockText: {
    marginTop: spacing.sm,
    fontSize: fontSize.md,
    fontWeight: '600',
    textAlign: 'center',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  skipButton: {
    position: 'absolute',
    bottom: 60,
    right: spacing.lg,
  },
  skipText: {
    fontSize: fontSize.sm,
  },
});
