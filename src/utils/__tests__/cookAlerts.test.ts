import * as Notifications from 'expo-notifications';
import type { CookAlert } from '../cook';
import { enableCookAlerts, setCookAlerts } from '../cookAlerts';

const mockPending = new Map<string, unknown>();
const slow = () => new Promise((resolve) => setTimeout(resolve, 2));

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(),
  requestPermissionsAsync: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  cancelAllScheduledNotificationsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
}));

const soon = (id: string): CookAlert => ({ id, at: Date.now() + 60_000, title: id, body: '' });

beforeEach(() => {
  mockPending.clear();
  (Notifications.cancelAllScheduledNotificationsAsync as jest.Mock).mockImplementation(async () => { await slow(); mockPending.clear(); });
  (Notifications.scheduleNotificationAsync as jest.Mock).mockImplementation(async (n) => { await slow(); mockPending.set(n.identifier, n); });
});

it('replaces whatever was pending', async () => {
  await setCookAlerts([soon('a'), soon('b')]);
  await setCookAlerts([soon('c')]);
  expect([...mockPending.keys()]).toEqual(['c']);
});

it('leaves nothing behind when a cook is paused while alerts are still being set', async () => {
  setCookAlerts([soon('a'), soon('b'), soon('c')]);
  await new Promise((resolve) => setTimeout(resolve, 5));
  await setCookAlerts([]);
  expect(mockPending.size).toBe(0);
});

it('skips alerts whose moment has passed', async () => {
  await setCookAlerts([{ ...soon('late'), at: Date.now() - 1 }, soon('ok')]);
  expect([...mockPending.keys()]).toEqual(['ok']);
});

it('keeps working after the phone refuses one', async () => {
  (Notifications.scheduleNotificationAsync as jest.Mock).mockRejectedValueOnce(new Error('no'));
  await setCookAlerts([soon('a')]);
  await setCookAlerts([soon('b')]);
  expect([...mockPending.keys()]).toEqual(['b']);
});

it('asks for permission once, and takes no for an answer', async () => {
  const get = Notifications.getPermissionsAsync as jest.Mock;
  const ask = Notifications.requestPermissionsAsync as jest.Mock;
  get.mockResolvedValue({ granted: false, canAskAgain: true });
  ask.mockResolvedValue({ granted: true });
  expect(await enableCookAlerts()).toBe(true);
  get.mockResolvedValue({ granted: false, canAskAgain: false });
  expect(await enableCookAlerts()).toBe(false);
  expect(ask).toHaveBeenCalledTimes(1);
});
