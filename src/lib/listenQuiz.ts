/*
 * The questions of the Listen screen (views/ListenView.vue), one word of the run at a time. Three ways to ask (Settings.listenAsk):
 *   meaning: the word is read aloud, its meaning is picked from four;
 *   word:    the word is read aloud, the written word is picked;
 *   recall:  the meaning is shown, the word is picked (nothing is read before the answer: it would give it away).
 * The wrong answers come from the same pool as a test's (lib/quiz.ts: words that look like it, never a second right answer). A word
 * that cannot be heard (a single kanji, an English word) is shown written in `meaning`, and asked as `recall` in `word`.
 */
import type { LightCard } from '../types';
import { canListen, meaningLabel, pickDistractors, type QuizOption } from './quiz';

type Rng = () => number;

export type ListenAsk = 'meaning' | 'word' | 'recall';
export const LISTEN_ASKS: ListenAsk[] = ['meaning', 'word', 'recall'];

export interface ListenQuestion {
  card: LightCard;
  heard: boolean; // the word is read aloud; false = something is shown instead: the word (pick 'meaning') or its meaning (pick 'word')
  pick: 'meaning' | 'word'; // what the options are
  options: QuizOption[];
  answerIndex: number;
}

/** The question for one word, or null when the pool has fewer than two other answers to offer (a run of one or two words). */
export function listenQuestion(card: LightCard, pool: LightCard[], ask: ListenAsk = 'meaning', rng: Rng = Math.random): ListenQuestion | null {
  const heard = ask !== 'recall' && canListen(card);
  const pick = ask === 'meaning' ? 'meaning' : 'word';
  // Picking a word: the same word can be in two decks, and must not be offered twice.
  const from = pick === 'word' ? [...new Map(pool.map((c) => [c.headword, c])).values()] : pool;
  // Heard, the wrong words must sound different; from its meaning, they must mean something else.
  const wrong = pickDistractors(card, from, pick === 'word' && heard ? 'listen' : 'meaning', rng);
  if (wrong.length < 2) return null;
  const all = [card, ...wrong];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  const options = all.map((c) => ({ id: c.id, label: pick === 'word' ? c.headword : meaningLabel(c) }));
  return { card, heard, pick, options, answerIndex: options.findIndex((o) => o.id === card.id) };
}

/** The cards of the run and the extra cards loaded for the wrong answers, each once. */
export function mergePool(run: LightCard[], extra: LightCard[]): LightCard[] {
  const seen = new Set<string>();
  const out: LightCard[] = [];
  for (const c of [...run, ...extra]) {
    if (seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  return out;
}
