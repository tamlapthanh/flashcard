import type { KanjiInfo } from '../types';

/*
 * The radicals of the kanji of a word, each with the kanji of the word that carry it, in the word's order.
 * A word has one section per distinct radical (two kanji sharing a radical share one section); kanji without radical data
 * (an older dictionary, a kana) are left out.
 */
export function radicalGroups(kanji: Pick<KanjiInfo, 'Literal' | 'Radical'>[]): { radical: string; literals: string[] }[] {
  const groups = new Map<string, string[]>();
  for (const k of kanji) {
    const radical = k.Radical?.trim();
    if (!radical) continue;
    const list = groups.get(radical);
    if (list) {
      if (!list.includes(k.Literal)) list.push(k.Literal);
    } else {
      groups.set(radical, [k.Literal]);
    }
  }
  return [...groups.entries()].map(([radical, literals]) => ({ radical, literals }));
}
