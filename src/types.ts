/* Shapes returned by flashmobile-server. */
export type StudyStatus = 'new' | 'learning' | 'learned' | 'skipped';
export type StudyResult = 'again' | 'learned' | 'skip' | 'new';

export interface Progress {
  status: StudyStatus;
  correct: number;
  wrong: number;
  lastReviewed: string | null;
}

export interface PitchMora {
  text: string;
  high: boolean;
  dropAfter: boolean;
  stepAfter: boolean;
}

export interface PitchView {
  morae: PitchMora[];
  particleHigh: boolean;
  label: string;
  note: string | null;
}

export interface RubyCell {
  text: string;
  ruby: string | null;
  morae: PitchMora[] | null;
}

export interface KanjiPart {
  Literal: string;
  HanViet: string | null;
  Meaning: string | null;
  Known?: boolean;
}

export interface KanjiCompound {
  Word: string;
  Reading: string | null;
  Vi: string | null;
  /** Sino-Vietnamese sound of the word (filled by the server; absent from an older server). */
  HanViet?: string | null;
}

export interface KanjiMnemonic {
  En: string | null;
  Ja: string | null;
  Vi: string | null;
}

export interface KanjiInfo {
  Literal: string;
  Onyomi: string[];
  Kunyomi: string[];
  Nanori: string[];
  HanViet: string | null;
  MeaningsEn: string[];
  MeaningsVi: string[];
  Strokes: number | null;
  Jlpt: number | null;
  Grade: number | null;
  Radical: string | null;
  RadicalHanViet?: string | null;
  RadicalMeaning?: string | null;
  Components: string[];
  /** Each component with its Han-Viet sound and meaning (filled by the server), for the memory hint. */
  Parts?: KanjiPart[];
  /** Every node of the PartEdges graph with its Han-Viet sound (filled by the server). */
  Tree?: KanjiPart[];
  StrokePaths?: string[] | null;
  PartEdges?: string[] | null;
  /** From LCT: compound words and a memory story; absent or null when the kanji has no notes. */
  Compounds?: KanjiCompound[] | null;
  Mnemonic?: KanjiMnemonic | null;
}

/* What the server sends for every card of a run: enough for the word list and the front of the card. */
export interface LightCard {
  id: string;
  deckId: string;
  lang: 'ja' | 'en';
  headword: string;
  reading: string | null;
  pos: string | null;
  meaning: string;
  hanviet: string | null;
  example: string | null;
  exampleVi: string | null;
  tags: string[];
  progress: Progress;
  /** The reading split under each kanji piece, for the word list (null when it cannot be aligned). */
  furigana: { text: string; ruby: string | null; morae: PitchMora[] | null }[] | null;
  /** The pitch line of the whole reading when it could not be split under the kanji. */
  pitchMorae: PitchMora[] | null;
}

/* The heavy part, fetched per card just before it is studied (see lib/cardDetail.ts). */
export interface CardDetail {
  id: string;
  english: string | null;
  note: string | null;
  ruby: RubyCell[] | null;
  pitch: PitchView | null;
  kanji: KanjiInfo[];
}

export type Card = LightCard & CardDetail;

export interface Deck {
  id: string;
  name: string;
  total: number;
  counts: Record<StudyStatus, number>;
  tags: { tag: string; count: number }[];
  due?: number; // words whose SRS review is due today (older servers do not send it)
  hard?: number; // "hard words": forgotten again and again (server hard.ts; older servers do not send it)
  isDefault?: boolean; // the dictionary LCT marks as default (listed first)
}

/** One word whose review is due (see src/lib/dueOrder.ts). */
export interface SrsDue {
  id: string;
  dueOn: string; // YYYY-MM-DD
}

export interface LookupResult {
  source: 'user' | 'dictionary';
  headword: string;
  reading: string | null;
  hanviet: string | null;
  meanings: string[];
  /** Each meaning with its part of speech (and English gloss when the dictionary has one). */
  senses: { pos: string | null; meaning: string; english: string | null }[];
  english: string | null;
  pitch: PitchView | null;
  /** Furigana cells of the word (null when the reading cannot be split under the kanji). */
  ruby: RubyCell[] | null;
  /** The kanji of the word in short form. */
  kanji: { literal: string; hanviet: string | null; meaning: string; jlpt: number | null; strokes: number | null }[];
  /** The user's study status when the word is one of their cards (null for dictionary-only words). */
  status: StudyStatus | null;
  example: string | null;
  exampleVi: string | null;
}

/* ---- tests (quizzes) ---- */

export type TestMode = 'mixed' | 'meaning' | 'listen' | 'reading';

/** A new test as the app sends it: every question with the ids of its options in the order shown. The server works out which answers are right. */
export interface TestCreateBody {
  sessionId: string;
  at: string;
  deckId: string;
  tags: string[];
  mode: TestMode;
  questions: { wordId: string; kind: 'meaning' | 'listen' | 'reading'; options: string[] }[];
}

/** A test with the score so far. answered counts the skipped questions too; total - answered is what is not done yet. */
export interface TestSessionInfo {
  sessionId: string;
  at: string;
  deckId: string;
  deckName: string;
  tags: string[];
  mode: TestMode;
  status: 'open' | 'done';
  total: number;
  nListen: number;
  nMeaning: number;
  nReading?: number; // older servers do not send the reading counts
  finishedAt: string | null;
  paperId?: string | null; // set when it is an attempt at a paper an admin made
  paperTitle?: string | null;
  answered: number;
  correct: number;
  answeredListen: number;
  correctListen: number;
  answeredMeaning: number;
  correctMeaning: number;
  answeredReading?: number;
  correctReading?: number;
}

/* ---- access: what each user may use (chosen by an admin) ---- */

export type AccessVoice = 'elevenlabs' | 'google' | 'device';

/** Switches stored with a user's access; defaultDecksOff = global default decks removed for this user. */
export interface UserAccessFeatures {
  chooseVoice?: boolean;
  /** The admin's default voice for this person (one of their allowed voices, or device); absent = the app default. */
  defaultVoice?: AccessVoice;
  defaultDecksOff?: string[];
}

/** One user on the admin's access screen. decks null: every deck (never limited); otherwise the EXTRA decks on top of the
    global defaultDecks. admin: always every deck, never limited. */
export interface UserAccessUser {
  user: string;
  admin: boolean;
  decks: string[] | null;
  features: UserAccessFeatures;
  voices: AccessVoice[];
}

export interface UserAccessInfo {
  decks: { id: string; name: string }[];
  /** The decks every normal user gets unless their own row takes them away; may be absent from an older server. */
  defaultDecks?: string[];
  voices: AccessVoice[];
  users: UserAccessUser[];
}

/** What the admin sends for one user (decks null = every deck; otherwise extra decks; voices = the modes that user may pick). */
export interface UserAccessBody {
  decks: string[] | null;
  features: UserAccessFeatures;
  voices: AccessVoice[];
}

/* ---- users: normal logins an admin manages (admins stay in the server's environment) ---- */

export interface ManagedUser {
  user: string;
  locked: boolean;
  /** ISO time of the last successful login, or null. */
  lastLoginAt: string | null;
}

export interface UsersInfo {
  users: ManagedUser[];
  admins: string[];
}

/** What an admin sends to change one user: a new name, a new password, and/or the lock. */
export interface UserPatch {
  user?: string;
  password?: string;
  locked?: boolean;
}

/* ---- papers: tests an admin makes, the same for every user ---- */

export interface PaperSource {
  deckId: string;
  deckName: string;
  tags: string[];
}

/** A paper with what the signed-in user did with it. deckId is '*' when it draws on several decks. */
export interface PaperInfo {
  paperId: string;
  title: string;
  createdBy: string;
  at: string;
  deckId: string;
  sources: PaperSource[];
  /** Who may take it; null or absent = everybody (older papers). */
  users?: string[] | null;
  mode: TestMode;
  total: number;
  nListen: number;
  nMeaning: number;
  nReading: number;
  attempts: number;
  done: number;
  bestCorrect: number | null;
  latest: { at: string; status: 'open' | 'done'; correct: number; answered: number } | null;
}

/** One attempt of one user at a paper (the admin sees all of them). */
export interface PaperResult {
  userId: string;
  sessionId: string;
  at: string;
  status: 'open' | 'done';
  total: number;
  finishedAt: string | null;
  answered: number;
  correct: number;
}

/** One attempt opened in full by the admin: every question with the word and what that person picked. */
export interface PaperAttemptDetail {
  attempt: PaperResult;
  answers: TestAnswerDetail[];
}

/** How one question of a paper went over every attempt of every user (answered includes skipped). */
export interface PaperQuestionStat {
  n: number;
  wordId: string;
  kind: 'meaning' | 'listen' | 'reading';
  taken: number;
  answered: number;
  correct: number;
  skipped: number;
  word: TestWord | null;
}

export interface PaperCreateBody {
  paperId: string;
  title: string;
  sources: { deckId: string; tags: string[] }[];
  /** The users to give it to; null = everybody. */
  users?: string[] | null;
  mode: TestMode;
  questions: { wordId: string; kind: 'meaning' | 'listen' | 'reading'; options: string[] }[];
}

export interface TestWord {
  id: string;
  headword: string;
  reading: string | null;
  meaning: string;
  hanviet?: string | null; // Sino-Vietnamese reading (older servers do not send it)
}

export interface TestAnswerDetail {
  n: number;
  kind: 'meaning' | 'listen' | 'reading';
  options: string[];
  answered: boolean; // false: not done yet
  correct: boolean;
  word: TestWord | null; // null: the word was removed from the dictionary since
  picked: TestWord | null; // null on an answered question: skipped
}

/** How one word went in the user's finished tests (answered includes skipped; taken includes questions left undone). */
export interface WordTestStat {
  wordId: string;
  taken: number;
  answered: number;
  correct: number;
  skipped: number;
}

/** One day of the study log (the device's own clock): how many answers of each kind. */
export interface StatsDay {
  day: string;
  again: number;
  learned: number;
  skip: number;
}
/** One user in GET /api/stats/users (admin only): their log per day over the last 90 days, the streak and the reviews due today. */
export interface StatsUser {
  user: string;
  admin: boolean;
  locked: boolean;
  lastLoginAt: string | null;
  days: StatsDay[];
  streak: { current: number; best: number };
  due: number;
}
/** GET /api/stats: the log per day (oldest first), the streak of days in a row and the reviews due on each of the next 7 days (today includes the overdue ones). */
export interface StatsInfo {
  user: string;
  today: string;
  days: StatsDay[];
  streak: { current: number; best: number };
  forecast: { day: string; count: number }[];
  /** Learned per deck, for the decks that user may study. */
  decks: { id: string; name: string; total: number; learned: number; isDefault: boolean }[];
  /** The ten hardest words: how often forgotten (Again) and remembered (Learned). Older servers do not send it. */
  hard?: { id: string; headword: string; reading: string | null; meaning: string; again: number; learned: number }[];
  /** The pairs of words mixed up in tests, the most often first (server mixups.ts). Older servers do not send it. */
  mixups?: MixupInfo[];
}

/** Two words taken for each other in tests; `kind`: the kind of question of the last time. */
export interface MixupInfo {
  count: number;
  kind: 'meaning' | 'listen' | 'reading';
  words: { id: string; deckId: string; headword: string; reading: string | null; meaning: string; hanviet: string | null }[];
}
