/* What the word list's auto play reads aloud, in Vietnamese: the Sino-Vietnamese reading of the word ("nhất"), then its meaning ("một"). */
import type { LightCard } from '../types';

/* Signs that would be spelled out ("Thứ ~, số ~") go, and alternatives get a short pause. */
const clean = (text: string): string =>
  text
    .replace(/[~～→*•]/g, ' ')
    .replace(/\s*[/;\n]\s*/g, ', ')
    .replace(/\s+/g, ' ')
    .replace(/ ,/g, ',')
    .trim();

/** The texts to read one after the other. A word without a Sino-Vietnamese reading (kana) has only its meaning; a meaning that is the same as the reading is read once. */
export function listTexts(card: LightCard): string[] {
  const hanviet = clean(card.hanviet ?? '').toLowerCase(); // stored in capitals, which a voice may spell letter by letter
  const meaning = clean(card.meaning.replace(/[(（][^()（）]*[\u3040-\u30ff\u4e00-\u9fff][^()（）]*[)）]/g, ' ')); // a Vietnamese voice cannot read the notes in Japanese
  return [hanviet, meaning.toLowerCase() === hanviet ? '' : meaning].filter(Boolean);
}
