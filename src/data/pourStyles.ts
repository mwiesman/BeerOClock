export type PourStyle = 'classic' | 'backbar' | 'cartoon' | 'pixel' | 'chalk' | 'neon' | 'space';
export type PourStylePreference = PourStyle | 'random';

export interface PourStyleInfo {
  id: PourStyle;
  name: string;
  desc: string;
  /** Shown when a locked style is tapped in Settings. Secret styles hide their name. */
  hint: string;
  secret: boolean;
  /** Lettering that stays readable over the scene. */
  title: { color: string; shadow: string };
}

const ON_DARK = { color: '#FCD34D', shadow: 'rgba(69,26,3,0.7)' };

export const POUR_STYLES: PourStyleInfo[] = [
  { id: 'classic', name: 'Classic', desc: 'Warm and hazy', hint: '', secret: false, title: ON_DARK },
  { id: 'backbar', name: 'Back Bar', desc: 'Pull up a stool', hint: 'Pour your first one out.', secret: false, title: ON_DARK },
  { id: 'cartoon', name: 'Cartoon', desc: 'It has feelings', hint: 'Anybody in there? Try knocking on the glass.', secret: true, title: { color: '#2B1330', shadow: 'rgba(255,255,255,0.35)' } },
  { id: 'pixel', name: '8-Bit', desc: 'Insert coin', hint: 'High scores take practice. Keep pouring.', secret: true, title: { color: '#FFD95A', shadow: '#0F0A1E' } },
  { id: 'chalk', name: 'Chalkboard', desc: 'Keeps your tally', hint: 'A long, slow cook earns a mark on the board.', secret: true, title: { color: '#F4F1E6', shadow: 'rgba(0,0,0,0.3)' } },
  { id: 'neon', name: 'Neon Sign', desc: 'Open late', hint: 'The sign only lights up after midnight.', secret: true, title: { color: '#FFD9A0', shadow: 'rgba(255,64,140,0.9)' } },
  { id: 'space', name: 'Space Age', desc: 'Meet the future', hint: 'There is no "up" in space. Turn it all the way over.', secret: true, title: { color: '#FFF3DC', shadow: 'rgba(11,57,84,0.8)' } },
];

export function pourStyleInfo(id: PourStyle): PourStyleInfo {
  return POUR_STYLES.find((s) => s.id === id) ?? POUR_STYLES[0];
}
