import { Alert } from 'react-native';
import type { AlertButton } from 'react-native';

/** The phone's own pop-up. See alert.web.ts for browsers. */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  Alert.alert(title, message, buttons);
}
