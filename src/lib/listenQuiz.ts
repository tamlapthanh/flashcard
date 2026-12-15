/*
 * Studying by ear (views/ListenView.vue): each word of the run is read aloud and its meaning is picked from four. The wrong meanings
 * come from the same pool as a test's (lib/quiz.ts: words that look like it, never a second right answer). A word that cannot be
 * heard (a single kanji, an English word) is shown written instead, with the same choice of meanings.
 */
import type { LightCard } from '../types';
import { canListen, meaningLabel, pickDistractors, type QuizQuestion } from './quiz';

type Rng = () => number;

/** The question for one word, or null when the pool has fewer than two other meanings to offer (a run of one or two words). */
export function listenQuestion(card: LightCard, pool: LightCard[], rng: Rng = Math.random): QuizQuestion | null {
  const wrong = pickDistractors(card, pool, 'meaning', rng);
  if (wrong.length < 2) return null;
  const all = [card, ...wrong];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [all[i], all[j]] = [all[j]!, all[i]!];
  }
  const options = all.map((c) => ({ id: c.id, label: meaningLabel(c) }));
  return { n: 0, kind: canListen(card) ? 'listen' : 'meaning', card, options, answerIndex: options.findIndex((o) => o.id === card.id) };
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
