import { useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { colors, fontSize, spacing } from '../theme';
import Button from './Button';
import Card from './Card';

interface TimeEntryProps {
  /** Seconds to start from, if there is a time already. */
  initial: number | null;
  onSave: (seconds: number) => void;
}

const digits = (text: string) => text.replace(/\D/g, '');

/** Minutes and seconds boxes. 90 seconds is fine: it counts as 1:30. */
export default function TimeEntry({ initial, onSave }: TimeEntryProps) {
  const [minutes, setMinutes] = useState(initial ? String(Math.floor(initial / 60)) : '');
  const [seconds, setSeconds] = useState(initial ? String(Math.floor(initial % 60)).padStart(2, '0') : '');
  const [missing, setMissing] = useState(false);
  const secondsBox = useRef<TextInput>(null);

  const changeMinutes = (text: string) => {
    const next = digits(text);
    setMissing(false);
    setMinutes(next);
    // Two digits is as long as it gets, so move along.
    if (next.length === 2 && next.length > minutes.length) secondsBox.current?.focus();
  };

  const save = () => {
    const total = Number(minutes) * 60 + Number(seconds);
    if (total > 0) onSave(total);
    else setMissing(true);
  };

  return (
    <View style={styles.entry}>
      <View style={styles.row}>
        <View style={styles.group}>
          <Card variant="inset">
            <TextInput
              style={styles.input}
              accessibilityLabel="Minutes"
              keyboardType="number-pad"
              placeholder="0"
              placeholderTextColor={colors.gray}
              value={minutes}
              onChangeText={changeMinutes}
              onSubmitEditing={() => secondsBox.current?.focus()}
              submitBehavior="submit"
              maxLength={2}
              autoFocus
              selectTextOnFocus
            />
          </Card>
          <Text style={styles.label}>min</Text>
        </View>
        <Text style={styles.colon}>:</Text>
        <View style={styles.group}>
          <Card variant="inset">
            <TextInput
              ref={secondsBox}
              style={styles.input}
              accessibilityLabel="Seconds"
              keyboardType="number-pad"
              placeholder="00"
              placeholderTextColor={colors.gray}
              value={seconds}
              onChangeText={(text) => { setMissing(false); setSeconds(digits(text)); }}
              onSubmitEditing={save}
              maxLength={2}
              selectTextOnFocus
            />
          </Card>
          <Text style={styles.label}>sec</Text>
        </View>
      </View>
      {missing && <Text style={styles.missing} accessibilityLiveRegion="polite">Put in a time first.</Text>}
      <Button title="Save Cold One Time" onPress={save} style={styles.save} />
    </View>
  );
}

const styles = StyleSheet.create({
  entry: {
    width: '100%',
    alignItems: 'center',
    gap: spacing.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
  },
  group: {
    alignItems: 'center',
  },
  input: {
    fontSize: fontSize.xxl,
    fontWeight: 'bold',
    color: colors.brown,
    textAlign: 'center',
    width: 90,
    paddingVertical: spacing.xs,
  },
  label: {
    fontSize: fontSize.sm,
    color: colors.grayDark,
    marginTop: spacing.xs,
  },
  colon: {
    fontSize: fontSize.xxl,
    fontWeight: 'bold',
    color: colors.brown,
    marginBottom: spacing.lg,
  },
  missing: {
    fontSize: fontSize.md,
    fontWeight: '600',
    color: colors.redDark,
  },
  save: {
    width: '100%',
  },
});
