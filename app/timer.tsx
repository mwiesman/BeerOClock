import { useState, useRef, useCallback, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { useRouter } from 'expo-router';
import { colors, spacing, fontSize, shadows } from '../src/theme';
import { showAlert } from '../src/utils/alert';
import { saveColdOneTime, getColdOneTime, formatTime, formatTimerDisplay } from '../src/utils/storage';
import ScreenBackground from '../src/components/ScreenBackground';
import Button from '../src/components/Button';
import Card from '../src/components/Card';
import StayAwake from '../src/components/StayAwake';
import TimeEntry from '../src/components/TimeEntry';
import { BeerIcon } from '../src/components/icons/RecipeIcons';

type TimerState = 'idle' | 'running' | 'stopped';

export default function TimerScreen() {
  const router = useRouter();
  const [timerState, setTimerState] = useState<TimerState>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [showManual, setShowManual] = useState(false);
  const [current, setCurrent] = useState<number | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const startTimeRef = useRef(0);

  useEffect(() => {
    getColdOneTime().then(setCurrent).catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, []);

  const startTimer = useCallback(() => {
    setTimerState('running');
    startTimeRef.current = Date.now() - elapsed * 1000;
    intervalRef.current = setInterval(() => {
      setElapsed((Date.now() - startTimeRef.current) / 1000);
    }, 100);
  }, [elapsed]);

  const stopTimer = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setTimerState('stopped');
  }, []);

  const resetTimer = useCallback(() => {
    if (intervalRef.current) clearInterval(intervalRef.current);
    setTimerState('idle');
    setElapsed(0);
  }, []);

  const saveTime = useCallback(
    async (seconds: number) => {
      if (seconds < 1) {
        showAlert('Too Fast!', "That's impossibly fast. Try again!");
        return;
      }
      await saveColdOneTime(seconds);
      showAlert(
        'Cold One Saved!',
        `Your Cold One is ${formatTime(seconds)}`,
        [{ text: 'Nice!', onPress: () => router.back() }]
      );
    },
    [router]
  );

  if (showManual) {
    return (
      <ScreenBackground>
        {/* Starts at the top so the keyboard never covers Save; a tap outside the boxes puts it away. */}
        <ScrollView contentContainerStyle={styles.manual} keyboardShouldPersistTaps="handled">
          <Text style={styles.heading}>Enter Your Cold One Time</Text>
          <Text style={styles.manualHint}>How long does it take you to drink a beer?</Text>
          <TimeEntry initial={current} onSave={saveTime} />
          <Button
            title="Use stopwatch instead"
            variant="secondary"
            onPress={() => setShowManual(false)}
            style={styles.linkBtn}
          />
        </ScrollView>
      </ScreenBackground>
    );
  }

  return (
    <ScreenBackground>
      {timerState === 'running' && <StayAwake />}
      <View style={styles.container}>
        <BeerIcon size={64} />
        <Text style={styles.heading}>
          {timerState === 'idle' && 'Ready to Time a Cold One?'}
          {timerState === 'running' && 'Drink Up!'}
          {timerState === 'stopped' && 'Done!'}
        </Text>
        <Text style={styles.hint}>
          {timerState === 'idle' && 'Start the timer when you start drinking'}
          {timerState === 'running' && 'Stop when you finish your beer'}
          {timerState === 'stopped' && 'Save this as your Cold One time?'}
        </Text>

        <Card variant="inset" style={styles.timerCard}>
          <Text style={styles.timerDisplay}>{formatTimerDisplay(elapsed)}</Text>
        </Card>

        <View style={styles.buttonContainer}>
          {timerState === 'idle' && (
            <Button title="Start Drinking" variant="success" onPress={startTimer} />
          )}
          {timerState === 'running' && (
            <Button title="Done!" variant="danger" onPress={stopTimer} />
          )}
          {timerState === 'stopped' && (
            <>
              <Button title="Save as My Cold One" onPress={() => saveTime(elapsed)} />
              <Button title="Try Again" variant="secondary" onPress={resetTimer} />
            </>
          )}
        </View>

        {timerState === 'idle' && (
          <Button
            title="Enter time manually instead"
            variant="secondary"
            onPress={() => setShowManual(true)}
            style={styles.linkBtn}
          />
        )}
      </View>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  heading: {
    fontSize: fontSize.xl,
    fontWeight: 'bold',
    color: colors.brown,
    textAlign: 'center',
    marginTop: spacing.md,
    marginBottom: spacing.xs,
  },
  hint: {
    fontSize: fontSize.md,
    color: colors.grayDark,
    textAlign: 'center',
    marginBottom: spacing.xl,
  },
  timerCard: {
    width: '100%',
    marginBottom: spacing.xl,
    alignItems: 'center',
  },
  timerDisplay: {
    fontSize: 72,
    fontWeight: 'bold',
    color: colors.brown,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  buttonContainer: {
    width: '100%',
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  linkBtn: {
    marginTop: spacing.sm,
    ...shadows.sm,
  },
  manual: {
    alignItems: 'center',
    padding: spacing.lg,
    paddingTop: spacing.sm,
  },
  manualHint: {
    fontSize: fontSize.md,
    color: colors.grayDark,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
});
