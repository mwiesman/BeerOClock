/** The cook timer screen, driven the way a person would. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Alert, AppState, BackHandler, Vibration } from 'react-native';
import CookTimerScreen from '../../app/cook-timer';
import { enableCookAlerts, setCookAlerts } from '../utils/cookAlerts';

let mockParams: Record<string, string> = {};
const mockRouter = { back: jest.fn(), dismissAll: jest.fn() };
jest.mock('expo-router', () => ({ useLocalSearchParams: () => mockParams, useRouter: () => mockRouter }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 34, left: 0, right: 0 }) }));
jest.mock('../utils/cookAlerts', () => ({
  enableCookAlerts: jest.fn(), setCookAlerts: jest.fn(), dismissCookAlerts: jest.fn(),
}));
const mockAwake = jest.fn();
const mockSleep = jest.fn();
jest.mock('expo-keep-awake', () => ({
  activateKeepAwakeAsync: async () => mockAwake(), deactivateKeepAwake: async () => mockSleep(),
}));

const settle = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const press = async (label: string | RegExp) => { fireEvent.press(screen.getByText(label)); await settle(); };
const lastAlerts = () => (setCookAlerts as jest.Mock).mock.calls.at(-1)[0];
let hardwareBack: () => boolean | null | undefined;
let changeAppState: (state: string) => void;

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('cold_one_seconds', '180');
  (enableCookAlerts as jest.Mock).mockResolvedValue(true);
  jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  jest.spyOn(Vibration, 'vibrate').mockImplementation(() => {});
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, fn) => { hardwareBack = fn; return { remove: jest.fn() }; });
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, fn) => { changeAppState = fn as never; return { remove: jest.fn() } as never; });
  mockParams = { recipeId: 'ny-strip' };
});
afterEach(() => jest.useRealTimers());

async function startFirstTimer() {
  render(<CookTimerScreen />);
  await settle();
  await press('Done with this step');
  await press('Next Step');
  await press('Start (4 min)');
}

it('schedules alerts, keeps the screen on, and rings when the step is done', async () => {
  await startFirstTimer();
  expect(lastAlerts().map((a: { id: string }) => a.id)).toEqual(['cook-step', 'cold-one-1']);
  expect(mockAwake).toHaveBeenCalled();
  screen.getByText(/You can lock your phone/);
  const scheduled = (setCookAlerts as jest.Mock).mock.calls.length;
  await settle(4 * 60_000 + 200);
  screen.getByText('Next Step');
  expect(mockSleep).toHaveBeenCalled();
  expect(Vibration.vibrate).toHaveBeenCalledWith([0, 500, 200, 500]);
  // The alert that is going off right now must not be cancelled.
  expect((setCookAlerts as jest.Mock).mock.calls.length).toBe(scheduled);
});

it('says nothing about Cold Ones just because you took a while to press Start or Resume', async () => {
  render(<CookTimerScreen />);
  await settle();
  await press('Done with this step');
  await press('Next Step');
  await settle(20_000);
  await press('Start (4 min)');
  await settle(1000);
  await press('Pause');
  await settle(20 * 60_000);
  await press('Resume');
  await settle(1000);
  expect(Alert.alert).not.toHaveBeenCalled();
  screen.getByText(/^03:58/);
});

it('mentions each Cold One once', async () => {
  await startFirstTimer();
  await settle(3 * 60_000 + 500);
  expect((Alert.alert as jest.Mock).mock.calls).toEqual([["That's 1 Cold One", 'NY Strip Steak is still cooking.']]);
});

it('cancels alerts while paused and moves them on resume', async () => {
  await startFirstTimer();
  const before = lastAlerts()[0].at;
  await settle(60_000);
  await press('Pause');
  expect(lastAlerts()).toEqual([]);
  await settle(120_000);
  await press('Resume');
  expect(lastAlerts()[0].at - before).toBeGreaterThanOrEqual(120_000);
});

it('warns when notifications are off, and relies on the screen instead', async () => {
  (enableCookAlerts as jest.Mock).mockResolvedValue(false);
  await startFirstTimer();
  screen.getByText(/keep the app open/);
  expect(lastAlerts()).toEqual([]);
});

it('lets the screen sleep on long steps, unless notifications are off', async () => {
  for (const allowed of [true, false]) {
    mockAwake.mockClear();
    (enableCookAlerts as jest.Mock).mockResolvedValue(allowed);
    mockParams = { recipeId: 'brisket' };
    render(<CookTimerScreen />);
    await settle();
    await press('Done with this step');
    await press('Next Step');
    await press(/^Start \(/);
    expect(mockAwake.mock.calls.length > 0).toBe(!allowed);
    screen.unmount();
  }
});

it('asks before the back button throws away a cook', async () => {
  await startFirstTimer();
  expect(hardwareBack()).toBe(true);
  expect(mockRouter.back).not.toHaveBeenCalled();
  const [title, , buttons] = (Alert.alert as jest.Mock).mock.calls.at(-1);
  expect(title).toBe('Quit Cooking?');
  await act(async () => buttons.find((b: { text: string }) => b.text === 'Quit').onPress());
  expect(mockRouter.back).toHaveBeenCalled();
  expect(lastAlerts()).toEqual([]);
  expect(await AsyncStorage.getItem('active_cook')).toBeNull();
});

it('just leaves if nothing has started', async () => {
  render(<CookTimerScreen />);
  await settle();
  hardwareBack();
  expect(Alert.alert).not.toHaveBeenCalled();
  expect(mockRouter.back).toHaveBeenCalled();
});

it('picks the cook back up after the app was shut down', async () => {
  await startFirstTimer();
  await settle(60_000);
  screen.unmount();
  jest.setSystemTime(Date.now() + 60_000);
  mockParams = { recipeId: 'ny-strip', resume: '1' };
  render(<CookTimerScreen />);
  await settle(100);
  screen.getByText('Step 2 of 4');
  screen.getByText(/^01:59/);
});

it('is quiet about what it missed: no buzz and no pile of messages', async () => {
  await startFirstTimer();
  screen.unmount();
  (Alert.alert as jest.Mock).mockClear();
  jest.setSystemTime(Date.now() + 60 * 60_000);
  mockParams = { recipeId: 'ny-strip', resume: '1' };
  render(<CookTimerScreen />);
  await settle(300);
  screen.getByText('Next Step');
  expect(Vibration.vibrate).not.toHaveBeenCalled();
  expect(Alert.alert).not.toHaveBeenCalled();
});

it('catches up quietly when the app comes back to the front', async () => {
  await startFirstTimer();
  jest.setSystemTime(Date.now() + 200_000);
  await act(async () => changeAppState('active'));
  expect(Alert.alert).not.toHaveBeenCalled();
});
