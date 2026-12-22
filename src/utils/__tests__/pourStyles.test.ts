import AsyncStorage from '@react-native-async-storage/async-storage';
import { POUR_STYLES } from '../../data/pourStyles';
import {
  choosePourStyle, getPourProgress, getPourStyle, POURS_FOR_PIXEL, recordCook, recordFlip, recordKnocks, recordPour, savePourStyle,
} from '../pourStyles';

const NOON = new Date(2026, 0, 10, 12, 0);
const at = (hour: number, minute = 0) => new Date(2026, 0, 10, hour, minute);

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('unlocking pour styles', () => {
  it('starts with only the classic look', async () => {
    expect(await getPourProgress()).toEqual({ poured: 0, unlocked: ['classic'] });
    expect(await getPourStyle()).toBe('classic');
  });

  it('unlocks the back bar after the first pour, and only announces it once', async () => {
    expect(await recordPour(NOON)).toEqual(['backbar']);
    expect(await recordPour(NOON)).toEqual([]);
    expect(await getPourProgress()).toEqual({ poured: 2, unlocked: ['classic', 'backbar'] });
  });

  it('does not change the chosen style when something unlocks', async () => {
    await recordPour(NOON);
    expect(await getPourStyle()).toBe('classic');
  });

  it('unlocks 8-bit on exactly the eighth pour', async () => {
    for (let i = 1; i < POURS_FOR_PIXEL; i++) expect(await recordPour(NOON)).not.toContain('pixel');
    expect(await recordPour(NOON)).toEqual(['pixel']);
  });

  it('unlocks the neon sign only between midnight and 5am', async () => {
    expect(await recordPour(at(23, 59))).not.toContain('neon');
    expect(await recordPour(at(5))).not.toContain('neon');
    expect(await recordPour(at(0))).toEqual(['neon']);
  });

  it('counts 4:59am as still open', async () => {
    expect(await recordPour(at(4, 59))).toContain('neon');
  });

  it('unlocks the chalkboard for cooks of five Cold Ones or more', async () => {
    expect(await recordCook(4.9)).toEqual([]);
    expect(await recordCook(5)).toEqual(['chalk']);
    expect(await recordCook(45)).toEqual([]);
  });

  it('unlocks the space age by turning the glass over, once', async () => {
    expect(await recordFlip()).toEqual(['space']);
    expect(await recordFlip()).toEqual([]);
  });

  it('keeps both unlocks when two land at once', async () => {
    await Promise.all([recordKnocks(), recordPour(NOON), recordCook(9)]);
    const { poured, unlocked } = await getPourProgress();
    expect(poured).toBe(1);
    expect([...unlocked].sort()).toEqual(['backbar', 'cartoon', 'chalk', 'classic']);
  });

  it.each(['not json', '{}', 'null', '{"poured":-3,"unlocked":"all"}', '{"poured":"x","unlocked":["gold"]}'])(
    'survives damaged progress: %s', async (saved) => {
      await AsyncStorage.setItem('pour_progress', saved);
      expect(await getPourProgress()).toEqual({ poured: 0, unlocked: ['classic'] });
    },
  );
});

describe('choosing a pour style', () => {
  it('remembers the choice, including "surprise me"', async () => {
    await savePourStyle('neon');
    expect(await getPourStyle()).toBe('neon');
    await savePourStyle('random');
    expect(await getPourStyle()).toBe('random');
    await AsyncStorage.setItem('pour_style', 'hologram');
    expect(await getPourStyle()).toBe('classic');
  });

  it('never draws a locked style', () => {
    expect(choosePourStyle('neon', ['classic'])).toBe('classic');
    expect(choosePourStyle('neon', ['classic', 'neon'])).toBe('neon');
    for (const roll of [0, 0.5, 0.999]) {
      expect(['classic', 'backbar']).toContain(choosePourStyle('random', ['classic', 'backbar'], () => roll));
    }
  });

  it('gives every locked style a hint', () => {
    for (const s of POUR_STYLES) if (s.id !== 'classic') expect(s.hint).not.toBe('');
  });
});
