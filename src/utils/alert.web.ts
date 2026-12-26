import type { AlertButton } from 'react-native';
import { colors, gradients } from '../theme';

/**
 * React Native's Alert does nothing in a browser, which would leave Quit and
 * Save looking broken. This is the same pop-up as a small dialog on the page.
 */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  const dialog = document.createElement('dialog');
  Object.assign(dialog.style, {
    width: 'min(300px, 84vw)', boxSizing: 'border-box', padding: '20px', borderRadius: '10px', textAlign: 'center',
    border: `1px solid ${colors.creamDark}`, background: `linear-gradient(${gradients.card.join(',')})`,
    color: colors.brown, boxShadow: '0 8px 24px rgba(69,26,3,0.45)', font: '16px/1.4 system-ui, sans-serif',
  });
  const heading = document.createElement('strong');
  heading.textContent = title;
  heading.style.fontSize = '20px';
  const text = document.createElement('p');
  text.textContent = message ?? '';
  text.style.margin = '8px 0 18px';
  const row = document.createElement('div');
  Object.assign(row.style, { display: 'flex', gap: '10px', justifyContent: 'center' });

  const choices: AlertButton[] = buttons?.length ? buttons : [{ text: 'OK' }];
  const close = (choice?: AlertButton) => {
    dialog.close();
    dialog.remove();
    choice?.onPress?.();
  };
  for (const choice of choices) {
    const plain = choice.style === 'cancel';
    const shades = plain ? gradients.buttonSecondary : choice.style === 'destructive' ? gradients.buttonDanger : gradients.button;
    const button = document.createElement('button');
    button.textContent = choice.text ?? 'OK';
    Object.assign(button.style, {
      flex: '1', minHeight: '44px', borderRadius: '10px', cursor: 'pointer', font: 'bold 16px system-ui, sans-serif',
      border: '1px solid rgba(0,0,0,0.15)', background: `linear-gradient(${shades.join(',')})`,
      color: plain ? colors.grayDark : choice.style === 'destructive' ? colors.white : colors.brown,
    });
    button.onclick = () => close(choice);
    row.append(button);
  }
  // Escape means "never mind", or just closes a message with a single button.
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    close(choices.length === 1 ? choices[0] : choices.find((c) => c.style === 'cancel'));
  });
  dialog.append(heading, text, row);
  document.body.append(dialog);
  dialog.showModal();
}
