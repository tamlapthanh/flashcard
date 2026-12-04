/*
 * Hán Việt → On: explains a pair that the dictionary already has (KanjiInfo.HanViet with KanjiInfo.Onyomi).
 * It never invents a reading: the rules below only say how the two sounds are close, and are shown only
 * when the real On reading matches them.
 *
 * The rules are tendencies, not a sound law: Go-on and Kan-on differ, and many words use a kun or a special reading.
 */
import type { KanjiInfo } from '../types';

export interface RubyLike {
  text: string;
  ruby: string | null;
}

export interface HanVietOnExample {
  word: string;
  reading: string | null;
  meaning: string | null;
}

export interface HanVietOnPair {
  on: string;
  rule: string | null;
  used: boolean;
}

export interface HanVietOnRow {
  literal: string;
  hanviet: string;
  pairs: HanVietOnPair[];
  examples: HanVietOnExample[];
}

export interface HanVietOnOptions {
  ruby?: readonly RubyLike[] | null;
  reading?: string | null;
  examples?: readonly HanVietOnExample[];
  maxPairs?: number;
  maxExamples?: number;
}

const HAN = /\p{Script=Han}/u;
const HAN_ALL = /\p{Script=Han}/gu;

/** The syllable without tone marks and with đ → d, for splitting the onset from the final. */
export function stripTones(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase();
}

/** Removes the tone marks only (not the quality marks ă â ê ô ơ ư), so a rule can say "-ôc", "-ât", "-ương". */
function stripToneMarks(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̣̀́̃̉]/g, '')
    .normalize('NFC')
    .toLowerCase();
}

const SINGLE_ONSETS = new Set([...'bcdghklmnpqrstvx']);

/** Splits one Hán Việt syllable into its onset and its final (with and without the quality marks). */
export function splitHanViet(hv: string): { onset: string; final: string; displayFinal: string } {
  const syllable = (hv.trim().split(/\s+/)[0] ?? '').normalize('NFC').toLowerCase();
  const ascii = stripTones(syllable);
  let length = 0;

  if (ascii.startsWith('qu')) length = 2;
  else if (ascii.startsWith('ngh')) length = 3;
  else if (ascii.startsWith('ng') || ascii.startsWith('nh')) length = 2;
  else if (ascii.startsWith('ch') || ascii.startsWith('gh') || ascii.startsWith('kh') || ascii.startsWith('ph') || ascii.startsWith('th') || ascii.startsWith('tr')) length = 2;
  else if (ascii.startsWith('gi')) length = 'aeiouy'.includes(ascii[2] ?? '') ? 2 : 1;
  else if (ascii[0] && SINGLE_ONSETS.has(ascii[0])) length = 1;

  const rawOnset = syllable.slice(0, length);
  const onset = rawOnset === 'đ' ? 'đ' : ascii.slice(0, length);
  return { onset, final: ascii.slice(length), displayFinal: stripToneMarks(syllable).slice(length) };
}

/** Katakana → hiragana; the prolonged sound mark ー is kept. */
export function toHiragana(text: string): string {
  return [...text]
    .map((ch) => {
      const code = ch.codePointAt(0) ?? 0;
      return code >= 0x30a1 && code <= 0x30f6 ? String.fromCodePoint(code - 0x60) : ch;
    })
    .join('');
}

function kanaOnly(text: string): string {
  return toHiragana(text.trim()).replace(/[^ぁ-ゖー]/g, '');
}

/** The onset of an On reading in Latin letters (g, k, sh, ch, j, ts, ky, ...), or '' for a vowel onset. */
export function onInitial(on: string): string {
  const h = kanaOnly(on);
  if (!h) return '';
  const two = h.slice(0, 2);
  const digraph: Record<string, string> = {
    'きゃ': 'ky', 'きゅ': 'ky', 'きょ': 'ky',
    'ぎゃ': 'gy', 'ぎゅ': 'gy', 'ぎょ': 'gy',
    'にゃ': 'ny', 'にゅ': 'ny', 'にょ': 'ny',
    'ひゃ': 'hy', 'ひゅ': 'hy', 'ひょ': 'hy',
    'びゃ': 'by', 'びゅ': 'by', 'びょ': 'by',
    'ぴゃ': 'py', 'ぴゅ': 'py', 'ぴょ': 'py',
    'みゃ': 'my', 'みゅ': 'my', 'みょ': 'my',
    'りゃ': 'ry', 'りゅ': 'ry', 'りょ': 'ry',
    'しゃ': 'sh', 'しゅ': 'sh', 'しょ': 'sh',
    'ちゃ': 'ch', 'ちゅ': 'ch', 'ちょ': 'ch',
    'じゃ': 'j', 'じゅ': 'j', 'じょ': 'j'
  };
  if (digraph[two]) return digraph[two]!;
  const table: Record<string, string> = {
    'あ': '', 'い': '', 'う': '', 'え': '', 'お': '',
    'か': 'k', 'き': 'k', 'く': 'k', 'け': 'k', 'こ': 'k',
    'が': 'g', 'ぎ': 'g', 'ぐ': 'g', 'げ': 'g', 'ご': 'g',
    'さ': 's', 'し': 'sh', 'す': 's', 'せ': 's', 'そ': 's',
    'ざ': 'z', 'じ': 'j', 'ず': 'z', 'ぜ': 'z', 'ぞ': 'z',
    'た': 't', 'ち': 'ch', 'つ': 'ts', 'て': 't', 'と': 't',
    'だ': 'd', 'ぢ': 'j', 'づ': 'z', 'で': 'd', 'ど': 'd',
    'な': 'n', 'に': 'n', 'ぬ': 'n', 'ね': 'n', 'の': 'n',
    'は': 'h', 'ひ': 'h', 'ふ': 'h', 'へ': 'h', 'ほ': 'h',
    'ば': 'b', 'び': 'b', 'ぶ': 'b', 'べ': 'b', 'ぼ': 'b',
    'ぱ': 'p', 'ぴ': 'p', 'ぷ': 'p', 'ぺ': 'p', 'ぽ': 'p',
    'ま': 'm', 'み': 'm', 'む': 'm', 'め': 'm', 'も': 'm',
    'や': 'y', 'ゆ': 'y', 'よ': 'y',
    'ら': 'r', 'り': 'r', 'る': 'r', 'れ': 'r', 'ろ': 'r',
    'わ': 'w', 'を': 'w', 'ん': ''
  };
  return table[h[0]!] ?? '';
}

/** The last mora of an On reading: く, ち, つ, ん, う, い, ... (small ゃゅょ stay with the kana before them). */
export function onLastMora(on: string): string {
  const h = kanaOnly(on);
  if (!h) return '';
  const chars = [...h];
  const last = chars[chars.length - 1]!;
  if (last === 'ー') return 'ー';
  if ('ゃゅょぁぃぅぇぉ'.includes(last) && chars.length >= 2) return chars[chars.length - 2]! + last;
  return last;
}

const MORA_ROMAN: Record<string, string> = {
  'あ': 'a', 'い': 'i', 'う': 'u', 'え': 'e', 'お': 'o',
  'か': 'ka', 'き': 'ki', 'く': 'ku', 'け': 'ke', 'こ': 'ko',
  'が': 'ga', 'ぎ': 'gi', 'ぐ': 'gu', 'げ': 'ge', 'ご': 'go',
  'さ': 'sa', 'し': 'shi', 'す': 'su', 'せ': 'se', 'そ': 'so',
  'ざ': 'za', 'じ': 'ji', 'ず': 'zu', 'ぜ': 'ze', 'ぞ': 'zo',
  'た': 'ta', 'ち': 'chi', 'つ': 'tsu', 'て': 'te', 'と': 'to',
  'だ': 'da', 'ぢ': 'ji', 'づ': 'zu', 'で': 'de', 'ど': 'do',
  'な': 'na', 'に': 'ni', 'ぬ': 'nu', 'ね': 'ne', 'の': 'no',
  'は': 'ha', 'ひ': 'hi', 'ふ': 'fu', 'へ': 'he', 'ほ': 'ho',
  'ば': 'ba', 'び': 'bi', 'ぶ': 'bu', 'べ': 'be', 'ぼ': 'bo',
  'ぱ': 'pa', 'ぴ': 'pi', 'ぷ': 'pu', 'ぺ': 'pe', 'ぽ': 'po',
  'ま': 'ma', 'み': 'mi', 'む': 'mu', 'め': 'me', 'も': 'mo',
  'や': 'ya', 'ゆ': 'yu', 'よ': 'yo',
  'ら': 'ra', 'り': 'ri', 'る': 'ru', 'れ': 're', 'ろ': 'ro',
  'わ': 'wa', 'を': 'wo', 'ん': 'n', 'ー': 'ō',
  'しゃ': 'sha', 'しゅ': 'shu', 'しょ': 'sho',
  'ちゃ': 'cha', 'ちゅ': 'chu', 'ちょ': 'cho',
  'じゃ': 'ja', 'じゅ': 'ju', 'じょ': 'jo',
  'きゃ': 'kya', 'きゅ': 'kyu', 'きょ': 'kyo',
  'ぎゃ': 'gya', 'ぎゅ': 'gyu', 'ぎょ': 'gyo',
  'にゃ': 'nya', 'にゅ': 'nyu', 'にょ': 'nyo',
  'ひゃ': 'hya', 'ひゅ': 'hyu', 'ひょ': 'hyo',
  'びゃ': 'bya', 'びゅ': 'byu', 'びょ': 'byo',
  'ぴゃ': 'pya', 'ぴゅ': 'pyu', 'ぴょ': 'pyo',
  'みゃ': 'mya', 'みゅ': 'myu', 'みょ': 'myo',
  'りゃ': 'rya', 'りゅ': 'ryu', 'りょ': 'ryo'
};

/** Hán Việt onsets that can stand behind each On onset. */
const INITIAL_RULES: Record<string, readonly string[]> = {
  b: ['h', 'b', 'by', 'hy'],
  ph: ['h', 'b'],
  v: ['b', 'm', 'w'],
  m: ['m', 'b', 'my'],
  d: ['y', 'z'],
  'đ': ['t', 'd'],
  t: ['t', 'ch', 's', 'sh', 'z', 'ts'],
  th: ['t', 's', 'sh', 'ch', 'j', 'd', 'w'],
  tr: ['ch', 't', 'j'],
  ch: ['s', 'sh', 'ch'],
  s: ['s', 'sh'],
  x: ['s', 'sh'],
  gi: ['k', 'g', 'ky', 'gy'],
  k: ['k', 'g', 'ky', 'gy'],
  c: ['k', 'g', 'ky', 'gy'],
  q: ['k', 'g', 'ky', 'gy'],
  qu: ['k', 'g', 'ky', 'gy'],
  kh: ['k', 'g', 'ky', 'gy'],
  h: ['k', 'g', 'gy', 'w'],
  l: ['r', 'ry'],
  nh: ['n', 'ny', 'j'],
  ng: ['g', 'gy'],
  ngh: ['g', 'gy'],
  n: ['n', 'ny', 'j'],
  r: ['r', 'ry'],
  g: ['g', 'k', 'gy', 'ky']
};

/** The last mora an On reading may end with for each Hán Việt final. */
const FINAL_RULES: Record<string, readonly string[]> = {
  a: ['あ', 'や'], ac: ['く', 'き', 'つ', 'ち'], ach: ['く', 'き', 'つ', 'ち'], ai: ['い'],
  am: ['ん'], an: ['ん'], ang: ['う', 'い', 'ん'], anh: ['い', 'う', 'ん'], ao: ['う'], ap: ['う', 'つ'], at: ['つ', 'ち'],
  'âc': ['く', 'き'], 'âm': ['ん'], 'ân': ['ん'], 'âp': ['う', 'つ'], 'ât': ['つ', 'ち'], 'âu': ['う'],
  e: ['え', 'い'], 'ê': ['え', 'い'], 'ên': ['ん'], 'êt': ['つ', 'ち'],
  i: ['い'], ia: ['あ', 'や'], ich: ['く', 'き', 'つ', 'ち'], 'iêm': ['ん'], 'iên': ['ん'], 'iêp': ['う', 'つ'], 'iêt': ['つ', 'ち'], 'iêu': ['う'],
  im: ['ん'], in: ['ん'], inh: ['い', 'う', 'ん'], it: ['つ', 'ち'], iu: ['う'],
  o: ['お', 'よ'], oc: ['く', 'き', 'つ', 'ち'], oi: ['い'], om: ['ん'], on: ['ん'], ong: ['う', 'い', 'ん'], op: ['う', 'つ'], ot: ['つ', 'ち'],
  'ô': ['お', 'よ'], 'ôc': ['く', 'き', 'つ', 'ち'], 'ôi': ['い'], 'ôm': ['ん'], 'ôn': ['ん'], 'ông': ['う', 'い', 'ん'], 'ôp': ['う', 'つ'], 'ôt': ['つ', 'ち'],
  'ơ': ['お', 'よ'], 'ơi': ['い'], 'ơm': ['ん'], 'ơn': ['ん'], 'ơp': ['う', 'つ'], 'ơt': ['つ', 'ち'],
  u: ['う', 'ゆ', 'く'], uc: ['く', 'き'], ung: ['う', 'ゆ'], 'uôc': ['く', 'き'], 'uôi': ['い'], 'uôm': ['ん'], 'uôn': ['ん'], 'uông': ['う', 'い', 'ん'], 'uôt': ['つ', 'ち'],
  uy: ['い'], 'uyên': ['ん'], 'uyêt': ['つ', 'ち'],
  'ư': ['う', 'ゆ'], 'ưc': ['く', 'き'], 'ưng': ['う', 'い', 'ん'], 'ươc': ['く', 'き'], 'ươi': ['い'], 'ươm': ['ん'], 'ươn': ['ん'], 'ương': ['う', 'い', 'ん'], 'ươp': ['う', 'つ'], 'ươt': ['つ', 'ち'], 'ưu': ['う'],
  y: ['い']
};

/**
 * The short rule for one Hán Việt / On pair, e.g. "h → g · -oc → -ku".
 * Returns null when neither the onset nor the final is in the tables (the pair is still shown by the caller).
 */
export function explainHanVietOn(hv: string, on: string): string | null {
  const { onset, final, displayFinal } = splitHanViet(hv);
  const initial = onInitial(on);
  const last = onLastMora(on);
  const parts: string[] = [];

  const initials = INITIAL_RULES[onset];
  if (onset && initial && initials?.includes(initial)) parts.push(`${onset} → ${initial}`);

  const finals = FINAL_RULES[displayFinal] ?? FINAL_RULES[final];
  if (last && finals?.includes(last)) {
    const right = MORA_ROMAN[last];
    if (right) parts.push(`-${displayFinal || final} → -${right}`);
  }

  return parts.length ? parts.join(' · ') : null;
}

export interface HanVietOnGuideOn {
  on: string;
  /** The On reading is the one used under this kanji in the current word. */
  used?: boolean;
}

export interface HanVietOnGuideEnding {
  /** The last mora, in hiragana. */
  mora: string;
  /** Its romanisation, when the table has one. */
  roman: string | null;
}

export interface HanVietOnGuidePair {
  on: string;
  /** Hiragana only; empty for a value that is not kana. */
  kana: string;
  used: boolean;
  /** The On onset in Latin letters; empty for a vowel onset. */
  initial: string;
  initialMatched: boolean;
  /** The last mora of the On reading, in hiragana. */
  lastMora: string;
  lastRoman: string | null;
  finalMatched: boolean;
  rule: string | null;
}

export interface HanVietOnRuleExample {
  literal: string;
  hanviet: string;
  on: string;
  /** A word that really uses this On, when the dictionary has one. */
  word: string | null;
  reading: string | null;
  meaning: string | null;
}

export interface HanVietOnOnsetRule {
  onset: string;
  initials: readonly string[];
}

export interface HanVietOnFinalRule {
  key: string;
  display: string;
  endings: readonly HanVietOnGuideEnding[];
}

export interface HanVietOnRules {
  onsets: readonly HanVietOnOnsetRule[];
  finals: readonly HanVietOnFinalRule[];
}

export interface HanVietOnGuide {
  /** The sound as stored, e.g. "học". */
  hanviet: string;
  /** The same sound for display, e.g. "HỌC". */
  display: string;
  onset: string;
  final: string;
  displayFinal: string;
  onsetKnown: boolean;
  finalKnown: boolean;
  /** On onsets the table allows for this Hán Việt onset (a copy, never the private table). */
  possibleInitials: readonly string[];
  /** On endings the table allows for this Hán Việt final, romanised. */
  possibleEndings: readonly HanVietOnGuideEnding[];
  pairs: HanVietOnGuidePair[];
}

/**
 * The structured version of the hint, for the "how it maps" guide. It explains only what the tables and the
 * dictionary already contain: the Hán Việt sound split into onset and final, the On initials/endings the tables
 * allow, and every On reading given for the character (not only the first `maxPairs`). Never invents a reading.
 */
export function hanVietOnGuide(hanviet: string, ons: readonly HanVietOnGuideOn[]): HanVietOnGuide | null {
  const sound = hanviet.trim();
  if (!sound) return null;

  const { onset, final, displayFinal } = splitHanViet(sound);
  const finals = FINAL_RULES[displayFinal] ?? FINAL_RULES[final] ?? [];
  const possibleInitials = [...(INITIAL_RULES[onset] ?? [])];
  const possibleEndings = finals.map((mora) => ({ mora, roman: MORA_ROMAN[mora] ?? null }));

  const pairs = ons.map(({ on, used }) => {
    const reading = on.trim();
    const kana = kanaOnly(reading);
    const initial = onInitial(reading);
    const lastMora = onLastMora(reading);
    return {
      on: reading,
      kana,
      used: used ?? false,
      initial,
      initialMatched: !!onset && !!initial && (INITIAL_RULES[onset]?.includes(initial) ?? false),
      lastMora,
      lastRoman: MORA_ROMAN[lastMora] ?? null,
      finalMatched: !!lastMora && finals.includes(lastMora),
      rule: explainHanVietOn(sound, reading)
    };
  });

  return {
    hanviet: sound,
    display: sound.toUpperCase(),
    onset,
    final,
    displayFinal,
    onsetKnown: possibleInitials.length > 0,
    finalKnown: possibleEndings.length > 0,
    possibleInitials,
    possibleEndings,
    pairs
  };
}

/**
 * The rule tables as plain data, for the "all rules" reference. The private tables stay private: every array is
 * a copy, so a caller cannot change the rules the hint uses. `q` is left out because `splitHanViet` always reads
 * "qu" (q never stands alone in Vietnamese); all other onsets are usable.
 */
export type HanVietOnCoda = 'c' | 'p' | 't' | 'mn' | 'ng' | 'vowel';

/** The coda family of a final key, for grouping the full reference by the last sound. */
export function hanVietOnCoda(key: string): HanVietOnCoda {
  if (key.endsWith('ch') || key.endsWith('c')) return 'c';
  if (key.endsWith('p')) return 'p';
  if (key.endsWith('t')) return 't';
  if (key.endsWith('ng') || key.endsWith('nh')) return 'ng';
  if (key.endsWith('m') || key.endsWith('n')) return 'mn';
  return 'vowel';
}

export function hanVietOnRules(): HanVietOnRules {
  const onsets = Object.entries(INITIAL_RULES)
    .filter(([onset]) => onset !== 'q')
    .map(([onset, initials]) => ({ onset, initials: [...initials] }));
  const finals = Object.entries(FINAL_RULES).map(([key, morae]) => ({
    key,
    display: `-${key}`,
    endings: morae.map((mora) => ({ mora, roman: MORA_ROMAN[mora] ?? null }))
  }));
  return { onsets, finals };
}

/** Kana that lose their voicing mark; used to see through rendaku (ざい → さい) without inventing an On. */
const UNVOICE: Record<string, string> = {
  'が': 'か', 'ぎ': 'き', 'ぐ': 'く', 'げ': 'け', 'ご': 'こ',
  'ざ': 'さ', 'じ': 'し', 'ず': 'す', 'ぜ': 'せ', 'ぞ': 'そ',
  'だ': 'た', 'ぢ': 'ち', 'づ': 'つ', 'で': 'て', 'ど': 'と',
  'ば': 'は', 'び': 'ひ', 'ぶ': 'ふ', 'べ': 'へ', 'ぼ': 'ほ',
  'ぱ': 'は', 'ぴ': 'ひ', 'ぷ': 'ふ', 'ぺ': 'へ', 'ぽ': 'ほ'
};

function unvoiceFirst(text: string): string {
  const chars = [...text];
  const first = chars[0];
  if (!first) return text;
  const plain = UNVOICE[first];
  return plain ? plain + chars.slice(1).join('') : text;
}

/** Whether a ruby chunk read in the word can be this On reading (exact, sokuon, or rendaku). */
export function rubyMatchesOn(ruby: string | null, on: string): boolean {
  const r = kanaOnly(ruby ?? '');
  const o = kanaOnly(on);
  if (!r || !o) return false;
  if (r === o) return true;

  if (r.endsWith('っ')) {
    const base = r.slice(0, -1);
    if (base && o.startsWith(base) && ['く', 'き', 'つ', 'ち', 'う'].includes(onLastMora(o))) return true;
  }

  const plain = unvoiceFirst(r);
  if (plain !== r && plain === o) return true;

  return false;
}

/** The On readings actually used by this kanji in the current word, from the ruby cells (or a single-kanji reading). */
export function usedOnsInWord(literal: string, onyomi: readonly string[], ruby: readonly RubyLike[] | null | undefined, reading?: string | null): Set<string> {
  const used = new Set<string>();
  if (!onyomi.length) return used;
  // A single-kanji card stores "On: … / Kun: …": that is a list, not the reading of this word.
  if (reading && /^\s*(On|Kun)\s*:/i.test(reading)) return used;

  const chunks: string[] = [];
  let previousHan = '';
  for (const cell of ruby ?? []) {
    const text = (cell.text ?? '').trim();
    let char = '';
    if (text === '々') char = previousHan;
    else if ([...text].length === 1 && HAN.test(text)) char = text;
    if (char) previousHan = char;
    if (!char || char !== literal || !cell.ruby) continue;
    chunks.push(cell.ruby);
  }
  // No ruby cell for this kanji (a word loaded without furigana): a one-kanji reading can still match exactly.
  if (!chunks.length && reading) chunks.push(reading);

  for (const chunk of chunks) for (const on of onyomi) if (rubyMatchesOn(chunk, on)) used.add(on);
  return used;
}

function examplesFor(kanji: KanjiInfo, max: number, pool?: readonly HanVietOnExample[]): HanVietOnExample[] {
  if (max <= 0) return [];
  const out: HanVietOnExample[] = [];
  const seen = new Set<string>();
  const add = (example: HanVietOnExample): void => {
    const word = example.word.trim();
    if (!word || word === kanji.Literal || !word.includes(kanji.Literal) || seen.has(word)) return;
    seen.add(word);
    out.push({ ...example, word });
  };
  for (const example of pool ?? []) {
    add(example);
    if (out.length >= max) return out;
  }
  for (const compound of kanji.Compounds ?? []) {
    add({ word: compound.Word, reading: compound.Reading, meaning: compound.Vi });
    if (out.length >= max) return out;
  }
  return out;
}

/** Rows for the hint: one per kanji that has both a Hán Việt and an On reading. */
export function hanVietOnRows(kanji: readonly KanjiInfo[], options: HanVietOnOptions = {}): HanVietOnRow[] {
  const rows: HanVietOnRow[] = [];
  const seen = new Set<string>();
  const maxPairs = Math.max(1, options.maxPairs ?? 4);
  const maxExamples = Math.max(0, options.maxExamples ?? 1);

  for (const record of kanji) {
    if (seen.has(record.Literal)) continue;
    seen.add(record.Literal);
    const hanviet = (record.HanViet ?? '').trim();
    if (!hanviet || !record.Onyomi?.length) continue;

    const used = usedOnsInWord(record.Literal, record.Onyomi, options.ruby, options.reading);
    const pairs = record.Onyomi.slice(0, maxPairs).map((on) => ({ on, rule: explainHanVietOn(hanviet, on), used: used.has(on) }));
    rows.push({ literal: record.Literal, hanviet, pairs, examples: examplesFor(record, maxExamples, options.examples) });
  }
  return rows;
}

/** Unique Han characters of a word, in order (at most 20: the /api/kanji limit). */
export function hanCharsOf(text: string): string {
  return [...new Set(text.match(HAN_ALL) ?? [])].slice(0, 20).join('');
}
