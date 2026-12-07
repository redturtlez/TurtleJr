/**
 * The single "Print bleed" menu used by both card creators. `none` and `0` are both the trim size with no bleed; they
 * differ only in the corners: `none` leaves them rounded and transparent, `0` squares them off.
 */
export const BLEED_CHOICES = ['none', '0', '1', '2'] as const;
export type BleedChoice = (typeof BLEED_CHOICES)[number];
export type CornerStyle = 'square' | 'rounded';

export function isBleedChoice(value: string): value is BleedChoice {
  return (BLEED_CHOICES as readonly string[]).includes(value);
}

export function bleedSettings(choice: BleedChoice): { bleed: 0 | 1 | 2; corners: CornerStyle } {
  if (choice === 'none') return { bleed: 0, corners: 'rounded' };
  return { bleed: choice === '1' ? 1 : choice === '2' ? 2 : 0, corners: 'square' };
}

export function bleedChoiceLabel(choice: BleedChoice, widthMm: number, heightMm: number): string {
  const name = choice === 'none' ? 'None (rounded corners)' : choice === '0' ? '0 mm (square corners)' : `${choice} mm per edge`;
  return `${name} — ${widthMm} × ${heightMm} mm`;
}
