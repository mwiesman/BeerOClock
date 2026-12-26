import { useCallback, useState } from 'react';
import { View, Text, StyleSheet, Switch, Pressable, Linking, ScrollView } from 'react-native';
import { PRIVACY_POLICY_URL } from '../src/data/links';
import { useRouter, useFocusEffect } from 'expo-router';
import { colors, spacing, fontSize, shadows } from '../src/theme';
import { showAlert } from '../src/utils/alert';
import {
  getColdOneTime,
  formatTime,
  getRemindersEnabled,
  saveRemindersEnabled,
  getGlassStyle,
  saveGlassStyle,
  GlassStyle,
} from '../src/utils/storage';
import { POUR_STYLES, PourStyle, PourStyleInfo, PourStylePreference } from '../src/data/pourStyles';
import { getPourProgress, getPourStyle, savePourStyle } from '../src/utils/pourStyles';
import ScreenBackground from '../src/components/ScreenBackground';
import Card from '../src/components/Card';
import Button from '../src/components/Button';
import SectionHeader from '../src/components/SectionHeader';
import { BeerIcon } from '../src/components/icons/RecipeIcons';
import { TIP_PRODUCT_IDS, TIP_DISPLAY, purchaseTip, isIAPAvailable, TipProductId } from '../src/utils/iap';

const GLASS_OPTIONS: { value: GlassStyle; label: string; desc: string }[] = [
  { value: 'random', label: 'Random', desc: 'Surprise me' },
  { value: 'pint', label: 'Pint', desc: 'Classic glass' },
  { value: 'mug', label: 'Mug', desc: 'Frosty handle' },
  { value: 'bottle', label: 'Bottle', desc: 'Longneck' },
  { value: 'can', label: 'Can', desc: 'Tall boy' },
];

export default function SettingsScreen() {
  const router = useRouter();
  const [coldOneTime, setColdOneTime] = useState<number | null>(null);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [glassStyle, setGlassStyle] = useState<GlassStyle>('random');
  const [pourStyle, setPourStyle] = useState<PourStylePreference>('classic');
  const [unlocked, setUnlocked] = useState<PourStyle[]>(['classic']);
  const [hint, setHint] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getColdOneTime().then(setColdOneTime).catch(() => {});
      getRemindersEnabled().then(setRemindersEnabled).catch(() => {});
      getGlassStyle().then(setGlassStyle).catch(() => {});
      getPourStyle().then(setPourStyle).catch(() => {});
      getPourProgress().then((p) => setUnlocked(p.unlocked)).catch(() => {});
      setHint(null);
    }, [])
  );

  const toggleReminders = async (value: boolean) => {
    setRemindersEnabled(value);
    await saveRemindersEnabled(value);
  };

  const selectGlass = async (style: GlassStyle) => {
    setGlassStyle(style);
    await saveGlassStyle(style);
  };

  const selectPourStyle = async (style: PourStylePreference) => {
    setHint(null);
    setPourStyle(style);
    await savePourStyle(style);
  };

  const renderPourStyle = (info: PourStyleInfo) => {
    const locked = !unlocked.includes(info.id);
    const selected = pourStyle === info.id;
    const label = locked && info.secret ? '???' : info.name;
    return (
      <Pressable
        key={info.id}
        onPress={() => (locked ? setHint(info.hint) : selectPourStyle(info.id))}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        accessibilityLabel={locked ? `${info.secret ? 'Secret style' : info.name}, locked` : info.name}
        accessibilityHint={locked ? 'Shows a hint' : undefined}
        style={[styles.glassOption, selected && styles.glassOptionSelected, locked && styles.glassOptionLocked]}
      >
        <Text style={[styles.glassOptionLabel, selected && styles.glassOptionLabelSelected]}>{label}</Text>
        <Text style={[styles.glassOptionDesc, selected && styles.glassOptionDescSelected, locked && styles.glassOptionDescLocked]}>
          {locked ? 'Locked' : info.desc}
        </Text>
      </Pressable>
    );
  };

  const handleTip = async (productId: TipProductId) => {
    const result = await purchaseTip(productId);
    showAlert(result.success ? 'Cheers!' : 'Oops', result.message);
  };

  return (
    <ScreenBackground>
      <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
        <SectionHeader title="Cold One" />

        <Card style={styles.row}>
          <View style={styles.rowInner}>
            <View style={styles.rowInfo}>
              <Text style={styles.rowLabel}>Your Cold One Time</Text>
              <Text style={styles.rowValue}>
                {coldOneTime ? formatTime(coldOneTime) : 'Not set'}
              </Text>
            </View>
            <Button
              title={coldOneTime ? 'Recalibrate' : 'Set'}
              onPress={() => router.push('/timer')}
              style={styles.rowButton}
              textStyle={styles.rowButtonText}
            />
          </View>
        </Card>

        <SectionHeader title="Reminders" />

        <Card style={styles.row}>
          <View style={styles.rowInner}>
            <View style={styles.rowInfo}>
              <Text style={styles.rowLabel}>Cold One Reminders</Text>
              <Text style={styles.rowHint}>
                A nudge each time another Cold One goes by on the clock while you cook
              </Text>
            </View>
            <Switch
              value={remindersEnabled}
              onValueChange={toggleReminders}
              trackColor={{ false: colors.grayLight, true: colors.amberLight }}
              thumbColor={remindersEnabled ? colors.amber : colors.gray}
            />
          </View>
        </Card>

        <SectionHeader title="Glass Style" />

        <Card style={styles.row}>
          <Text style={styles.rowLabel}>Pour One Out Glass</Text>
          <Text style={styles.rowHint}>Choose your glass for the opening animation</Text>
          <View style={styles.glassOptions}>
            {GLASS_OPTIONS.map((opt) => {
              const selected = glassStyle === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => selectGlass(opt.value)}
                  style={[
                    styles.glassOption,
                    selected && styles.glassOptionSelected,
                  ]}
                >
                  <Text style={[styles.glassOptionLabel, selected && styles.glassOptionLabelSelected]}>
                    {opt.label}
                  </Text>
                  <Text style={[styles.glassOptionDesc, selected && styles.glassOptionDescSelected]}>
                    {opt.desc}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        <SectionHeader title="Pour Style" />

        <Card style={styles.row}>
          <Text style={styles.rowLabel}>Pour One Out Style</Text>
          <Text style={styles.rowHint}>
            {hint ?? (unlocked.length < POUR_STYLES.length
              ? `${unlocked.length} of ${POUR_STYLES.length} unlocked. Tap a locked one for a hint.`
              : 'All unlocked. Respect.')}
          </Text>
          <View style={styles.glassOptions}>
            {POUR_STYLES.map(renderPourStyle)}
          </View>
          {unlocked.length > 1 && (
            <View style={styles.shuffleRow}>
              <Text style={styles.rowLabel}>Surprise me every time</Text>
              <Switch
                value={pourStyle === 'random'}
                onValueChange={(on) => selectPourStyle(on ? 'random' : 'classic')}
                accessibilityLabel="Surprise me with a different pour style every time"
                trackColor={{ false: colors.grayLight, true: colors.amberLight }}
                thumbColor={pourStyle === 'random' ? colors.amber : colors.gray}
              />
            </View>
          )}
          <Button
            title="Pour One Out"
            variant="primary"
            onPress={() => router.push('/')}
            style={styles.pourButton}
          />
        </Card>

        <SectionHeader title="About" />

        <Card style={styles.row}>
          <View>
            <Text style={styles.rowLabel}>Beer O'Clock v1.0.0</Text>
            <Text style={styles.rowHint}>Cooking time, measured in Cold Ones</Text>
            <Text style={styles.rowHint}>
              A Cold One is a unit of time, not a target. Please drink responsibly.
            </Text>
          </View>
          <Button
            title="Privacy Policy"
            variant="secondary"
            onPress={() => { Linking.openURL(PRIVACY_POLICY_URL).catch(() => {}); }}
            style={styles.pourButton}
            textStyle={styles.rowButtonText}
          />
        </Card>

        {/* Hidden until purchases really work: stores reject "coming soon" features. */}
        {isIAPAvailable() && <SectionHeader title="Support" />}
        {isIAPAvailable() && <Card style={styles.row}>
          <Text style={styles.supportText}>
            Enjoying Beer O'Clock? Buy me a Cold One!
          </Text>
          <View style={styles.tipRow}>
            {TIP_PRODUCT_IDS.map((id) => {
              const tip = TIP_DISPLAY[id];
              return (
                <View key={id} style={styles.tipOption}>
                  <Text style={styles.tipName}>{tip.name}</Text>
                  <Button
                    title={tip.price}
                    variant="primary"
                    onPress={() => handleTip(id)}
                    style={styles.tipButton}
                    textStyle={styles.tipButtonText}
                  />
                  <Text style={styles.tipDesc}>{tip.description}</Text>
                </View>
              );
            })}
          </View>
        </Card>}

        <Card variant="dark" style={styles.dedicationCard}>
          <View style={styles.dedicationInner}>
            <BeerIcon size={32} />
            <Text style={styles.dedicationText}>
              For Jim O. and my father.
            </Text>
          </View>
        </Card>
      </ScrollView>
    </ScreenBackground>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  contentContainer: {
    padding: spacing.md,
    paddingBottom: spacing.xl,
  },
  row: {
    marginBottom: spacing.sm,
  },
  rowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowInfo: {
    flex: 1,
    marginRight: spacing.md,
  },
  rowLabel: {
    fontSize: fontSize.md,
    color: colors.brown,
    fontWeight: '600',
  },
  rowValue: {
    fontSize: fontSize.sm,
    color: colors.amberDeep,
    fontWeight: '600',
    marginTop: spacing.xs,
  },
  rowHint: {
    fontSize: fontSize.sm,
    color: colors.grayDark,
    marginTop: spacing.xs,
  },
  rowButton: {
    ...shadows.sm,
  },
  rowButtonText: {
    fontSize: fontSize.sm,
  },
  glassOptions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
    marginTop: spacing.md,
  },
  glassOption: {
    minWidth: 70,
    flexGrow: 1,
    flexBasis: '28%',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: colors.grayLight,
    backgroundColor: colors.white,
  },
  glassOptionSelected: {
    borderColor: colors.amber,
    backgroundColor: colors.creamDark,
  },
  glassOptionLocked: {
    backgroundColor: colors.grayLight,
    borderStyle: 'dashed',
    borderColor: colors.gray,
  },
  shuffleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: spacing.md,
  },
  glassOptionLabel: {
    fontSize: fontSize.sm,
    fontWeight: 'bold',
    color: colors.grayDark,
  },
  glassOptionLabelSelected: {
    color: colors.brown,
  },
  glassOptionDesc: {
    fontSize: 11,
    color: colors.grayDark,
    marginTop: 2,
  },
  glassOptionDescSelected: {
    color: colors.amberDeep,
  },
  glassOptionDescLocked: {
    color: colors.grayDark,
  },
  pourButton: {
    marginTop: spacing.md,
  },
  supportText: {
    fontSize: fontSize.md,
    color: colors.brown,
    textAlign: 'center',
    marginBottom: spacing.md,
  },
  tipRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  tipOption: {
    flex: 1,
    alignItems: 'center',
    gap: spacing.xs,
  },
  tipName: {
    fontSize: fontSize.sm,
    fontWeight: 'bold' as const,
    color: colors.brown,
    textAlign: 'center',
  },
  tipDesc: {
    fontSize: 12,
    color: colors.brownMedium,
    textAlign: 'center',
  },
  tipButton: {
    ...shadows.sm,
  },
  tipButtonText: {
    fontSize: fontSize.sm,
  },
  dedicationCard: {
    marginTop: spacing.sm,
  },
  dedicationInner: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  dedicationText: {
    color: colors.amberLight,
    fontSize: fontSize.md,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 24,
    fontStyle: 'italic',
  },
});
