<script setup lang="ts">
/*
 * Studying by ear (Settings > study by ear, or the "Listen" button of the study screen): the run being studied, one word at a time, is
 * read aloud and its meaning is picked from four; the switch on top asks for the word instead, by ear or from its meaning (lib/listenQuiz.ts). Right = Learned, wrong or "I don't know" = Again (the word comes
 * back at the end of the run), the same results as the buttons of the study screen, so the progress, the SRS schedule, today's New
 * words and "Hard words" all follow. It uses the run of the study screen (store: activeSession): switching back and forth keeps the
 * place. When the run is finished the study screen takes over again (StudyLoadView), with its usual summary.
 * The look is the test screen's (quiz.css).
 */
import { computed, onMounted, onUnmounted, reactive, ref, shallowRef, watch } from 'vue';
import { localDay, pendingResults, submitResult, api } from '../api';
import { auth } from '../auth';
import { cardTextVars } from '../cardText';
import HanVietOnHint from '../components/HanVietOnHint.vue';
import ReadingText from '../components/ReadingText.vue';
import TopBar from '../components/TopBar.vue';
import { t } from '../i18n';
import { LISTEN_ASKS, listenQuestion, mergePool, type ListenQuestion } from '../lib/listenQuiz';
import { noteNewWord } from '../lib/newToday';
import { meaningLabel, spoken } from '../lib/quiz';
import { prefetchSpeech, speakJapanese, stopSpeaking } from '../lib/speech';
import { useVoiceBadge } from '../lib/voiceBadge';
import { vFitLine } from '../lib/fitLine';
import type { StudySession } from '../session';
import { settings } from '../settings';
import { activeSession, saveRun } from '../store';
import type { LightCard } from '../types';

const s = reactive(activeSession.value!) as StudySession;
/* Every step of the run is written down, so a reload brings it back where it was (as on the study screen). */
watch(() => `${s.queue.length}:${s.queue[0]?.id}:${s.learned}:${s.again}:${s.skipped}`, saveRun);

const textVars = computed(() => cardTextVars(settings.cardText));
const pending = ref(pendingResults());

/* The wrong meanings come from the run itself, and from the whole of its decks once they are in (a short run, such as a few due
   words, would otherwise offer the same few meanings over and over). At most three decks; offline the run alone is used. */
const extra = shallowRef<LightCard[]>([]);
const pool = computed(() => mergePool(s.cards, extra.value));
const loadingDecks = ref(true); // until the decks are in, a short run cannot know whether it has enough meanings
let gone = false;
onUnmounted(() => (gone = true));
async function loadDecks(): Promise<void> {
  const decks = [...new Set(s.cards.map((c) => c.deckId).filter(Boolean))].slice(0, 3);
  const cards: LightCard[] = [];
  try {
    for (const deck of decks) cards.push(...(await api.cards({ deck, tags: [], status: ['new', 'learning', 'learned', 'skipped'] })).cards);
  } catch {
    /* offline or the server is asleep: the run alone */
  }
  if (gone) return;
  if (cards.length) extra.value = cards;
  loadingDecks.value = false;
}

const question = shallowRef<ListenQuestion | null>(null);
const picked = ref<number | null>(null); // the option tapped; -1 = "I don't know"
const reveal = computed(() => picked.value !== null);
const right = computed(() => !!question.value && picked.value === question.value.answerIndex);
const turn = ref(0); // a word answered Again may come straight back (the only word left): a new turn still asks it afresh

/* The word on screen changed: a new question (new wrong answers each time a word comes back), read aloud after a short while
   (the sound device needs a moment to wake, as on the test screen); the next word's voice is fetched meanwhile. */
const LISTEN_DELAY_MS = 450;
let playTimer: ReturnType<typeof setTimeout> | undefined;
function ask(): void {
  clearTimeout(playTimer);
  const c = s.current;
  picked.value = null;
  question.value = c ? listenQuestion(c, pool.value, settings.listenAsk) : null;
  const next = s.queue[1];
  if (next) prefetchSpeech(spoken(next), s.deckName, settings.autoSaveVoice);
  if (question.value?.heard) playTimer = setTimeout(play, LISTEN_DELAY_MS);
}
watch([() => s.current?.id, turn], ask);
/* The decks came in while a question with too few meanings was showing: ask it again with the bigger pool. */
watch(extra, () => {
  if (!question.value && !reveal.value) ask();
});

/* Another way to ask: at once for a word not answered yet, from the next word when the answer is already showing. */
watch(
  () => settings.listenAsk,
  () => {
    if (reveal.value) return;
    stopSpeaking();
    speaking.value = false;
    ask();
  }
);
const askText = computed(() => {
  const q = question.value;
  if (!q) return '';
  if (q.heard) return q.pick === 'word' ? t('test.askListen') : t('listen.ask');
  return q.pick === 'word' ? t('listen.askWord') : t('listen.askWritten');
});

const speaking = ref(false);
const { badge: voiceBadge, text: voiceBadgeText, note: voiceNote } = useVoiceBadge(speaking);
function play(): void {
  const q = question.value;
  if (!q) return;
  stopSpeaking();
  speaking.value = true;
  speakJapanese(spoken(q.card), () => (speaking.value = false), s.deckName, settings.autoSaveVoice);
}

function pick(i: number): void {
  if (reveal.value || !question.value) return;
  picked.value = i;
  // the word is read again with its answer on screen (a word shown written is read now for the first time)
  if (question.value.card.lang === 'ja') play();
}

async function next(): Promise<void> {
  const q = question.value;
  if (!q || !reveal.value) return;
  stopSpeaking();
  speaking.value = false;
  const result = right.value ? 'learned' : 'again';
  const answered = s.answer(result);
  turn.value++;
  if (!answered) return;
  // "Study today": a New word answered for the first time today uses up one of today's New words (as on the study screen)
  if (answered.progress.status === 'new') noteNewWord(auth.user, answered.id, localDay());
  await submitResult(answered.id, result);
  pending.value = pendingResults();
}

/* Too few words for a choice (a run of one or two words): back to the cards. */
function toCards(): void {
  stopSpeaking();
  settings.studyListen = false;
}

function onKey(e: KeyboardEvent): void {
  const q = question.value;
  if (!q) return;
  if (!reveal.value && /^[1-4]$/.test(e.key)) {
    const i = Number(e.key) - 1;
    if (i < q.options.length) pick(i);
  } else if (reveal.value && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    void next();
  } else if (e.key.toLowerCase() === 'p' && q.card.lang === 'ja' && (reveal.value || q.heard || q.pick === 'meaning')) play(); // asked for the word by its meaning: reading it would be the answer
}

onMounted(() => {
  window.addEventListener('keydown', onKey);
  ask();
  void loadDecks();
});
onUnmounted(() => {
  window.removeEventListener('keydown', onKey);
  clearTimeout(playTimer);
  stopSpeaking();
});
</script>

<template>
  <TopBar :title="s.deckName">
    <v-btn icon="mdi-cards-outline" variant="text" :aria-label="t('listen.toCards')" :data-tip="t('listen.toCards')" data-testid="listen-to-cards" @click="toCards" />
  </TopBar>
  <v-container class="listenpage quiz" :style="textVars" data-testid="listen-page">
    <div class="progress">
      <v-progress-linear :model-value="(100 * (s.total - s.remaining)) / Math.max(1, s.total)" height="6" rounded color="primary" bg-color="surface-variant" />
      <div class="count text-caption">
        {{ s.position }} / {{ s.total }}
        <v-icon v-if="pending > 0" icon="mdi-cloud-upload-outline" size="14" class="ml-1" :title="t('study.unsentTip')" />
      </div>
    </div>

    <v-btn-toggle v-model="settings.listenAsk" mandatory density="comfortable" color="primary" variant="outlined" divided class="w-100 askkind" :aria-label="t('set.listenAsk')" data-testid="listen-ask">
      <v-btn v-for="a in LISTEN_ASKS" :key="a" :value="a" size="small" class="flex-grow-1">{{ t(`listen.kind.${a}`) }}</v-btn>
    </v-btn-toggle>

    <template v-if="question">
      <div class="paper-card qcard">
        <div class="ask">{{ askText }}</div>
        <button v-if="question.heard" type="button" class="speak" :class="[speaking && voiceBadge ? 'src-' + voiceBadge.source : '', { 'spk-playing': speaking }]" :title="speaking && voiceBadge ? voiceBadgeText : undefined" :aria-label="t('test.replay')" :data-tip="t('test.replay')" data-testid="listen-play" @click="play">
          <v-icon icon="mdi-volume-high" size="30" />
        </button>
        <div v-else-if="question.pick === 'meaning'" v-fit-line.always class="qword jp">{{ question.card.headword }}</div>
        <div v-else class="qmeaning" data-testid="listen-meaning">{{ meaningLabel(question.card) }}</div>
        <span v-if="question.heard && voiceNote" class="voicenote" role="status">{{ voiceNote }}</span>
      </div>

      <div class="options" role="group">
        <button
          v-for="(o, i) in question.options"
          :key="o.id"
          type="button"
          class="opt"
          :class="[`c${i}`, { jp: question.pick === 'word', right: reveal && i === question.answerIndex, bad: reveal && i === picked && i !== question.answerIndex, dim: reveal && i !== picked && i !== question.answerIndex, done: reveal }]"
          :aria-disabled="reveal"
          data-testid="listen-option"
          @click="pick(i)"
        >
          <span class="ofit"><span v-fit-line.always class="otext">{{ o.label }}</span></span>
          <v-icon v-if="reveal && i === question.answerIndex" icon="mdi-check-circle" size="20" class="mark" />
          <v-icon v-else-if="reveal && i === picked" icon="mdi-close-circle" size="20" class="mark" />
        </button>
      </div>
      <div v-if="!reveal" class="skiprow">
        <v-btn variant="tonal" color="info" prepend-icon="mdi-help-circle-outline" :data-tip="t('listen.dontKnowTip')" data-testid="listen-dont-know" @click="pick(-1)">{{ t('listen.dontKnow') }}</v-btn>
      </div>

      <!-- after the answer: the word itself, read again; Next grades it (right = Learned, otherwise Again) -->
      <div v-if="reveal" class="paper-card feedback" :class="{ ok: right }" role="status" aria-live="polite" data-testid="listen-feedback">
        <div class="verdict">
          <v-icon :icon="right ? 'mdi-check-circle' : picked === -1 ? 'mdi-help-circle' : 'mdi-close-circle'" size="20" />
          {{ right ? t('test.right') : picked === -1 ? t('listen.shown') : t('test.wrong') }}
        </div>
        <div class="fword jp">{{ question.card.headword }}</div>
        <div v-if="question.card.reading" class="freading jp"><ReadingText :reading="question.card.reading" /></div>
        <div class="fmeaning">{{ question.card.meaning }}</div>
        <HanVietOnHint v-if="settings.showHanViet" :headword="question.card.headword" :reading="question.card.reading" :ruby="question.card.furigana" compact class="fhvon" />
        <div class="text-caption text-medium-emphasis mt-2">{{ right ? t('listen.asLearned') : t('listen.asAgain') }}</div>
        <v-btn block color="primary" size="large" class="mt-3" append-icon="mdi-arrow-right" data-testid="listen-next" @click="next">{{ t('test.next') }}</v-btn>
      </div>
    </template>

    <div v-else-if="s.current && loadingDecks" class="paper-card qcard" role="status" data-testid="listen-loading">
      <v-progress-circular indeterminate color="primary" />
      <div class="ask">{{ t('study.loading') }}</div>
    </div>
    <div v-else-if="s.current" class="paper-card qcard" data-testid="listen-few">
      <div class="ask">{{ t('listen.tooFew') }}</div>
      <v-btn variant="tonal" color="primary" prepend-icon="mdi-cards-outline" @click="toCards">{{ t('listen.toCards') }}</v-btn>
    </div>
  </v-container>
</template>

<style scoped>
/* the page of the test screen (TestView .testpage) */
.listenpage {
  max-width: 560px;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-inline: 12px;
  padding-top: 8px;
  padding-bottom: 24px;
}
</style>
