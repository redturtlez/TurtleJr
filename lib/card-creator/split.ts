/** What the Yu-Gi-Oh creator hands to the grid splitter (see docs/card-grid-splitter.md). */
import { cardTemplate, isAnime, type Card } from './model';
import type { SplitDetails } from '../card-split/compose';
import { HIDDEN_TEXT, type PieceText } from '../card-split/piece-text';

const TEXT_KEYS = ['name', 'attack', 'defense'] as const;

/** The text that can differ from card to card. Anime cards show only ATK and DEF; Spells and Traps only a name. */
export function splitTextFields(card: Card): { key: (typeof TEXT_KEYS)[number]; label: string; value: string }[] {
  const selected = cardTemplate(card), monster = !selected.category;
  return [
    ...(isAnime(card) ? [] : [{ key: 'name' as const, label: 'Name', value: card.name }]),
    ...(monster ? [{ key: 'attack' as const, label: 'ATK', value: card.attack }] : []),
    // Link monsters and cards without levels print no DEF.
    ...(monster && !selected.arrows && !selected.hideLevels ? [{ key: 'defense' as const, label: 'DEF', value: card.defense }] : []),
  ];
}

export function withPieceText(card: Card, text: PieceText | undefined): Card {
  const piece = { ...card };
  for (const key of TEXT_KEYS) if (text?.[key]) piece[key] = text[key] === HIDDEN_TEXT ? '' : text[key];
  return piece;
}

/** The "ATK/" and "DEF/" labels to leave off along with a hidden value. */
export const hiddenLabels = (text: PieceText | undefined) => (['attack', 'defense'] as const).filter(key => text?.[key] === HIDDEN_TEXT);

/** The corners of the simple border: name and level on top, ATK and DEF below. */
export function splitDetails(card: Card): SplitDetails {
  const selected = cardTemplate(card), values = new Map(splitTextFields(card).map(field => [field.key, field.value]));
  const rating = selected.category ? selected.label
    : isAnime(card) || selected.hideLevels ? ''
    : selected.arrows ? `Link-${card.linkArrows.length}`
    : `${card.templateId === 'xyz' ? 'Rank' : 'Level'} ${card.level}`;
  const stat = (label: string, value: string | undefined) => (value ? `${label} ${value}` : '');
  return {
    title: values.get('name') ?? '',
    titleRight: rating,
    footer: stat('ATK', values.get('attack')),
    footerRight: stat('DEF', values.get('defense')),
  };
}
