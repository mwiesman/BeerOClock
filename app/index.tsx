import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import Button from '../src/components/Button';
import PourScene from '../src/pour';
import type { PourStatus } from '../src/pour/PourScene';
import { ALL_CONTAINERS, ContainerType } from '../src/pour/containers';
import { colors, fontSize, spacing } from '../src/theme';
import { getGlassStyle } from '../src/utils/storage';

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
  const [container, setContainer] = useState<ContainerType | null>(null);
  const [status, setStatus] = useState<PourStatus>({ phase: 'filling', stalled: false, dragToTip: false });

  useEffect(() => {
    const surprise = () => ALL_CONTAINERS[Math.floor(Math.random() * ALL_CONTAINERS.length)];
    getGlassStyle()
      .then((pref) => setContainer(pref === 'random' ? surprise() : pref))
      .catch(() => setContainer(surprise()));
  }, []);

  useEffect(() => {
    if (status.phase !== 'done') return;
    const timer = setTimeout(() => router.replace('/home'), 1800);
    return () => clearTimeout(timer);
  }, [status.phase, router]);

  const onStatus = useCallback((next: PourStatus) => setStatus(next), []);

  return (
    <View style={styles.container}>
      {container && <PourScene container={container} onStatus={onStatus} />}
      <Text style={styles.topText} pointerEvents="none">{message(status, container)}</Text>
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
  topText: {
    position: 'absolute',
    top: '10%',
    left: spacing.lg,
    right: spacing.lg,
    color: colors.amberLight,
    fontSize: fontSize.xl,
    fontWeight: 'bold',
    textAlign: 'center',
    textShadowColor: 'rgba(69,26,3,0.7)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 4,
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
