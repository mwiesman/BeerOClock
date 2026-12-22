import type { CookAlert } from './cook';

/** Browsers can't schedule notifications for later, so the page has to stay open. */
export async function enableCookAlerts(): Promise<boolean> { return false; }
export async function setCookAlerts(_alerts: CookAlert[]): Promise<void> {}
export function dismissCookAlerts(): void {}
