import { useState, useEffect, useRef, useCallback } from 'react';
import {
  View, Text, StyleSheet, AppState, BackHandler, ScrollView, useWindowDimensions, Vibration,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, spacing, fontSize, shadows } from '../src/theme';
import { showAlert } from '../src/utils/alert';
import {
  getColdOneTime,
  formatColdOnes,
  toColdOnes,
  getRemindersEnabled,
} from '../src/utils/storage';
import {
  checkTimer, clearCook, coldOneMessage, coldOnesPassed, Cook, cookAlerts, formatCountdown, loadCook, newCook, nextStep,
  pauseStep, resumeStep, saveCook, secondsLeft, shareLeft, startStep,
} from '../src/utils/cook';
import { dismissCookAlerts, enableCookAlerts, setCookAlerts } from '../src/utils/cookAlerts';
import { recordCook } from '../src/utils/pourStyles';
import { PourStyle, pourStyleInfo } from '../src/data/pourStyles';
import { Recipe, recipes } from '../src/data/recipes';
import { recipeIconMap, BeerIcon, FireIcon } from '../src/components/icons/RecipeIcons';
import ScreenBackground from '../src/components/ScreenBackground';
import Button from '../src/components/Button';
import Card from '../src/components/Card';
import BeerTimer from '../src/components/BeerTimer';
import StayAwake from '../src/components/StayAwake';

/** Longer steps than this let the screen sleep, and rely on the notification. */
const STAY_AWAKE_MINUTES = 30;
/** A timer that ran out longer ago than this did so while you were away. */
const JUST_NOW_MS = 2000;

export default function CookTimerScreen() {
  const { recipeId, resume } = useLocalSearchParams<{ recipeId: string; resume?: string }>();
  const recipe = recipes.find((r) => r.id === recipeId);
  const [saved, setSaved] = useState<Cook | null>(null);

  useEffect(() => {
    // Only pick up where we left off when asked to; "Start Grilling" starts over.
    const fresh = newCook(recipeId);
    if (!resume) { setSaved(fresh); return; }
    loadCook()
      .then((cook) => setSaved(cook?.recipeId === recipeId ? cook : fresh))
      .catch(() => setSaved(fresh));
  }, [recipeId, resume]);

  if (!recipe) return <RecipeNotFound />;
  if (!saved) return <ScreenBackground><View /></ScreenBackground>;
  return <CookTimer recipe={recipe} initial={saved} />;
}

function RecipeNotFound() {
  const router = useRouter();
  return (
    <ScreenBackground>
      <View style={styles.container}>
        <Text style={styles.heading}>Recipe not found</Text>
        <Button title="Go Back" onPress={() => router.back()} />
      </View>
    </ScreenBackground>
  );
}

function CookTimer({ recipe, initial }: { recipe: Recipe; initial: Cook }) {
  const router = useRouter();
  const [cook, setCook] = useState(initial);
  const [now, setNow] = useState(() => Date.now());
  const [coldOneTime, setColdOneTime] = useState<number | null>(null);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [unlocked, setUnlocked] = useState<PourStyle[]>([]);
  // null until we know whether the phone will let us send notifications.
  const [alertsOn, setAlertsOn] = useState<boolean | null>(null);
  const [wakes, setWakes] = useState(0);
  // The last Cold One mentioned; null means "whatever has passed by now".
  const announced = useRef<number | null>(null);

  // The cook and the clock move together, so a step never starts in the past.
  const change = (next: (time: number) => Cook) => {
    const time = Date.now();
    setNow(time);
    setCook(next(time));
  };

  const cookState = cook.state;
  const currentStep = recipe.steps[cook.stepIndex];
  const hasTimer = currentStep.timeMinutes !== undefined;
  const remaining = cookState === 'ready' ? (currentStep.timeMinutes ?? 0) * 60 : secondsLeft(cook, now);
  const { height, width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // Everything fits without scrolling, down to the smallest phones.
  const dialSize = Math.round(Math.max(150, Math.min(290, Math.min(width, 460) - 90, (height - 420) * 0.62)));

  useEffect(() => {
    getColdOneTime().then(setColdOneTime).catch(() => {});
    getRemindersEnabled().then(setRemindersEnabled).catch(() => {});
  }, []);

  // Keep the saved copy up to date, in case the app is shut down mid-cook.
  useEffect(() => {
    if (cookState === 'finished') clearCook().catch(() => {});
    else if (cook !== initial || cook.stepIndex > 0) saveCook(cook).catch(() => {});
  }, [cook, cookState, initial]);

  // Ask about notifications once there is something to be notified about.
  const timing = cookState === 'cooking';
  useEffect(() => {
    if (timing) enableCookAlerts().then(setAlertsOn);
  }, [timing]);

  // Whenever the plan changes, tell the phone. A step that just finished is left
  // alone: its alert is going off right now.
  useEffect(() => {
    if (cookState === 'step-done') return;
    const coldOne = remindersEnabled ? coldOneTime : null;
    setCookAlerts(alertsOn ? cookAlerts(cook, recipe, coldOne, Date.now()) : []);
  }, [cook, cookState, recipe, coldOneTime, remindersEnabled, alertsOn, wakes]);

  // Coming back to the app: catch up quietly on what the phone already announced.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      if (alertsOn) announced.current = null;
      dismissCookAlerts();
      setNow(Date.now());
      setWakes((n) => n + 1);
    });
    return () => subscription.remove();
  }, [alertsOn]);

  useEffect(() => {
    if (cook.state !== 'cooking') return;
    const tick = () => {
      const time = Date.now();
      setNow(time);
      const next = checkTimer(cook, recipe, time);
      if (next === cook) return;
      if (time - cook.endsAt < JUST_NOW_MS) Vibration.vibrate([0, 500, 200, 500]);
      setCook(next);
    };
    tick();
    const interval = setInterval(tick, 100);
    return () => clearInterval(interval);
  }, [cook, recipe]);

  // Cold One reminders that carry across steps
  const passed = coldOneTime ? coldOnesPassed(cook, recipe, coldOneTime, now) : null;
  useEffect(() => {
    if (passed === null || !timing) return;
    const last = announced.current ?? passed;
    announced.current = Math.max(last, passed);
    if (passed <= last || !remindersEnabled) return;
    const { title, body } = coldOneMessage(passed, recipe);
    Vibration.vibrate(200);
    showAlert(title, body);
  }, [passed, timing, remindersEnabled, recipe, wakes]);

  // Long cooks earn a pour style.
  useEffect(() => {
    if (cookState !== 'finished' || !coldOneTime) return;
    recordCook(toColdOnes(recipe.totalTimeMinutes, coldOneTime)).then(setUnlocked).catch(() => {});
  }, [cookState, recipe, coldOneTime]);

  const quit = useCallback(() => {
    setCookAlerts([]);
    clearCook().catch(() => {});
    router.back();
  }, [router]);

  const started = cook.stepIndex > 0 || cookState !== 'ready';
  const confirmQuit = useCallback(() => {
    if (!started) { quit(); return; }
    showAlert(
      'Quit Cooking?',
      'Your timer progress will be lost.',
      [
        { text: 'Keep Cooking', style: 'cancel' },
        { text: 'Quit', style: 'destructive', onPress: quit },
      ]
    );
  }, [started, quit]);

  // Android's back button gets the same question as Quit.
  useEffect(() => {
    if (cookState === 'finished') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      confirmQuit();
      return true;
    });
    return () => subscription.remove();
  }, [cookState, confirmQuit]);

  const IconComponent = recipeIconMap[recipe.icon] || BeerIcon;
  const totalColdOnes = coldOneTime
    ? toColdOnes(recipe.totalTimeMinutes, coldOneTime)
    : null;

  const displayColdOne = passed === null ? null : passed + 1;

  if (cookState === 'finished') {
    return (
      <ScreenBackground>
        <View style={styles.container}>
          <FireIcon size={80} />
          <Text style={styles.heading}>Done!</Text>
          <Text style={styles.subtext}>
            Your {recipe.name} is ready!
          </Text>
          {totalColdOnes !== null && (
            <Card style={styles.summaryCard}>
              <View style={styles.summaryInner}>
                <BeerIcon size={36} />
                <Text style={styles.coldOneSummary}>
                  That was about {formatColdOnes(totalColdOnes)}
                </Text>
              </View>
            </Card>
          )}
          {unlocked.length > 0 && (
            <Card variant="dark" style={styles.summaryCard}>
              <Text style={styles.unlockText}>
                {`New pour style unlocked: ${pourStyleInfo(unlocked[0]).name}. Find it in Settings.`}
              </Text>
            </Card>
          )}
          <Button title="Back to Home" onPress={() => router.dismissAll()} />
        </View>
      </ScreenBackground>
    );
  }

  const shortStep = (currentStep.timeMinutes ?? 0) <= STAY_AWAKE_MINUTES;

  return (
    <ScreenBackground>
      {timing && (shortStep || alertsOn === false) && <StayAwake />}
      <ScrollView contentContainerStyle={[styles.cooking, { paddingBottom: Math.max(spacing.lg, insets.bottom + spacing.sm) }]} showsVerticalScrollIndicator={false}>
        <View style={styles.topRow}>
          <Text style={styles.progressText}>
            Step {cook.stepIndex + 1} of {recipe.steps.length}
          </Text>
          <Button
            title="Quit"
            variant="secondary"
            onPress={confirmQuit}
            style={styles.quitButton}
            textStyle={styles.quitText}
          />
        </View>

        <Card style={hasTimer ? styles.stepCard : { ...styles.stepCard, ...styles.stepCardAlone }}>
          <View style={styles.stepInner}>
            <IconComponent size={52} />
            <Text style={styles.stepInstruction}>{currentStep.instruction}</Text>
          </View>
        </Card>

        {hasTimer && <BeerTimer left={shareLeft(cook, recipe, now)} size={dialSize} time={formatCountdown(remaining)} />}

        {displayColdOne && coldOneTime && cookState === 'cooking' && remindersEnabled && (
          <View style={styles.coldOneRow}>
            <BeerIcon size={24} />
            <Text style={styles.coldOneTracker}>
              Cold One #{displayColdOne}
            </Text>
          </View>
        )}

        {timing && alertsOn !== null && (
          <Text style={styles.alertNote}>
            {alertsOn
              ? "You can lock your phone. We'll tell you when it's time."
              : "Notifications are off, so keep the app open or you'll miss the timer."}
          </Text>
        )}

        <View style={[styles.buttonContainer, styles.actions]}>
          {cookState === 'ready' && (
            <Button
              title={hasTimer ? `Start (${currentStep.timeMinutes} min)` : 'Done with this step'}
              variant="success"
              onPress={() => change((time) => startStep(cook, recipe, time))}
            />
          )}
          {cookState === 'cooking' && (
            <Button title="Pause" variant="primary" onPress={() => change((time) => pauseStep(cook, time))} />
          )}
          {cookState === 'paused' && (
            <>
              <Button title="Resume" variant="success" onPress={() => change((time) => resumeStep(cook, time))} />
              <Button title="Skip Step" variant="secondary" onPress={() => change((time) => nextStep(cook, recipe, time))} />
            </>
          )}
          {cookState === 'step-done' && (
            <Button
              title={cook.stepIndex < recipe.steps.length - 1 ? 'Next Step' : 'Finish!'}
              onPress={() => change((time) => nextStep(cook, recipe, time))}
            />
          )}
        </View>
      </ScrollView>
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
  cooking: {
    flexGrow: 1,
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
  },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  quitButton: {
    ...shadows.sm,
  },
  quitText: {
    fontSize: fontSize.sm,
  },
  progressText: {
    fontSize: fontSize.md,
    color: colors.brownMedium,
    fontWeight: '600',
  },
  stepCard: {
    width: '100%',
  },
  stepCardAlone: {
    marginVertical: 'auto',
  },
  // Keeps the buttons at the bottom, so nothing above them moves between states.
  actions: {
    marginTop: 'auto',
  },
  stepInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  stepInstruction: {
    flex: 1,
    fontSize: fontSize.lg,
    color: colors.brown,
    lineHeight: 26,
  },
  coldOneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  coldOneTracker: {
    fontSize: fontSize.lg,
    color: colors.amberDeep,
    fontWeight: 'bold',
  },
  alertNote: {
    fontSize: fontSize.sm,
    color: colors.grayDark,
    textAlign: 'center',
  },
  buttonContainer: {
    width: '100%',
    gap: spacing.md,
  },
  unlockText: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.amberLight,
    textAlign: 'center',
  },
  heading: {
    fontSize: fontSize.xxl,
    fontWeight: 'bold',
    color: colors.brown,
    marginTop: spacing.md,
    marginBottom: spacing.md,
  },
  subtext: {
    fontSize: fontSize.lg,
    color: colors.grayDark,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  summaryCard: {
    marginBottom: spacing.xl,
    width: '100%',
  },
  summaryInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
  },
  coldOneSummary: {
    fontSize: fontSize.xl,
    color: colors.amberDeep,
    fontWeight: 'bold',
  },
});
