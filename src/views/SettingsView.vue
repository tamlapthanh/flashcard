<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { me, pendingResults, type VoiceMode } from '../api';
import Flag from '../components/Flag.vue';
import TopBar from '../components/TopBar.vue';
import { t } from '../i18n';
import { LISTEN_ASKS } from '../lib/listenQuiz';
import CardTextEditor from '../components/CardTextEditor.vue';
import { clearSpeechCaches } from '../lib/speech';
import { clearSamples, samplesJson, sampleStats } from '../lib/strokeSamples';
import { AUTO_MAX_SEC, AUTO_MIN_SEC, DAILY_GOALS, NEW_PER_DAY, settings, type ChosenVoice } from '../settings';

/* The three groups of settings fold away: tap a heading to show or hide it (all folded at first, each with a one-line summary). */
const open = reactive({ size: false, direction: false, display: false, auto: false, write: false, voice: false });

/* Auto play times: whole seconds, within the limits of the settings. */
function bump(key: 'autoFrontSec' | 'autoBackSec' | 'listAutoSec', delta: number): void {
  settings[key] = Math.min(AUTO_MAX_SEC, Math.max(AUTO_MIN_SEC, settings[key] + delta));
}
/* The strokes the user marked as right (kept on this device): copied out as JSON to tune the check with. */
const copied = ref(false);
async function copySamples(): Promise<void> {
  try {
    await navigator.clipboard.writeText(samplesJson());
    copied.value = true;
    setTimeout(() => (copied.value = false), 2000);
  } catch {
    /* the browser did not allow the clipboard */
  }
}
const voiceName = (p: VoiceMode): string => (p === 'device' ? t('set.voiceDevice') : p === 'google' ? t('set.voiceGoogle') : t('set.voiceElevenlabs'));
/* A user the admin lets pick a voice: between the voices on their list (settings.voice, synced like the rest). It only
   changes what plays for this user; the provider engines keep the admin's voice/model/speed for each service. */
const mySwitching = ref(false);
async function switchMyVoice(provider: unknown): Promise<void> {
  if (typeof provider !== 'string' || mySwitching.value || !me.voiceChoices.includes(provider as VoiceMode)) return;
  mySwitching.value = true;
  try {
    settings.voice = provider as ChosenVoice;
    me.voiceProvider = provider as VoiceMode;
    await clearSpeechCaches(); // the files made by another voice must never play again
  } finally {
    mySwitching.value = false;
  }
}

const directionSummary = computed(() => (settings.direction === 'forward' ? t('deck.dirForward') : t('deck.dirReverse')));
</script>

<style>
/* Light mode: the page behind the Settings cards is white too (the green gradient is the page of every other screen). Only while this screen is open. */
.v-application:not(.v-theme--dark):has(.settings-page) {
  background: #fff !important;
}
/* This screen is long: without a background of its own, the cards scroll behind the transparent top bar and its title and menu button
   look as if they had scrolled away. White matches the page above; dark mode keeps the page gradient (fixed), whose top is #123619. */
.v-application:not(.v-theme--dark):has(.settings-page) .v-app-bar.v-toolbar {
  background: #fff !important;
}
.v-theme--dark:has(.settings-page) .v-app-bar.v-toolbar {
  background: #101f20 !important;
}
/* Soft Mint: the page and the bar are the mint page colour, not the plain white of the original light theme. */
.v-application.v-theme--soft-mint:has(.settings-page) {
  background: #f2f8f2 !important;
}
.v-application.v-theme--soft-mint:has(.settings-page) .v-app-bar.v-toolbar {
  background: #f2f8f2 !important;
}
/* Ocean Blue: the page gradient of the theme, its top colour behind the fixed bar. */
.v-application.v-theme--ocean-blue:has(.settings-page) {
  background: var(--page) !important;
}
.v-application.v-theme--ocean-blue:has(.settings-page) .v-app-bar.v-toolbar {
  background: #eaf3fc !important;
}
</style>

<style scoped>
/* The page keeps the full width of the window, like the other screens; only the controls that would
   otherwise stretch (theme buttons, strictness toggle, the voice selects) are capped below. */
/* The admin voice editor rendered inline on the Users screen: show only the voice section. */
.settings-page {
  width: 100%;
}
/* The list of switches is a Vuetify v-list, which paints its own surface colour over .soft-card: give it the same paper as every other card. */
.soft-card.v-list,
.soft-card.v-list :deep(.v-list-item) {
  background: var(--paper);
}
/* Light mode: the texts of this screen are a dark warm brown (easier on the eyes than black); the Vuetify text colour is the one setting. */
.warm {
  --v-theme-on-surface: 43, 33, 24; /* #2b2118 */
  color: #2b2118;
  --paper: #fff; /* light mode: the cards of this screen (and what is inside them) are white instead of cream */
}
/* Light mode: the section bars are the app's main green (a clear leaf-green tint on the white page), a deeper one when open */
.warm .sechead {
  background: color-mix(in srgb, var(--leaf) 26%, #fff);
  border-color: color-mix(in srgb, var(--leaf) 45%, #fff);
}
.warm .sechead[aria-expanded='true'] {
  background: color-mix(in srgb, var(--leaf) 42%, #fff);
  border-color: var(--leaf);
}
.warm .sechead .glyph {
  background: color-mix(in srgb, var(--leaf) 30%, #fff);
}
.warm :deep(.v-list-item-subtitle),
.warm .hint {
  color: #6b5a4a !important;
  opacity: 1;
}
/* Phones have no mouse, hence no tooltips: the tooltip switch is hidden there. */
@media not all and (hover: hover) and (pointer: fine) {
  .webonly {
    display: none;
  }
}
.langflags {
  display: flex;
  justify-content: center;
  gap: 18px;
  padding: 4px 0;
}
.langpick {
  padding: 4px 6px 6px;
  border: 0;
  border-bottom: 3px solid transparent;
  background: transparent;
  opacity: 0.4;
  transition: opacity 0.15s;
  cursor: pointer;
}
.langpick.on {
  opacity: 1;
  border-bottom-color: rgb(var(--v-theme-primary));
}
.sechead {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  margin: 0 0 8px;
  padding: 10px 12px;
  border: 1.5px solid var(--paper-edge);
  border-radius: 14px;
  background: color-mix(in srgb, var(--leaf) 10%, var(--paper)); /* a soft leaf-tinted bar */
  box-shadow: 0 2px 0 var(--btn-edge-soft-hi); /* small 3D edge, like the buttons */
  transition: background 0.15s ease, border-color 0.15s ease, box-shadow 0.12s ease;
  color: #4e342e; /* deep brown: the three section headings stand apart from the green title above them */
  font-weight: 700;
  text-align: start;
  cursor: pointer;
}
.sechead {
  outline: none; /* no black focus ring: the green edge below is the focus / open mark */
}
.sechead:focus-visible,
.sechead[aria-expanded='true'] {
  border-color: var(--leaf); /* the open section has a green edge */
}
.sechead[aria-expanded='true'] {
  background: color-mix(in srgb, var(--leaf) 18%, var(--paper));
  margin-bottom: 1px; /* what opens under it sits right up against it */
}
.sechead:active {
  box-shadow: 0 0 0 transparent;
  transform: translateY(2px);
}
@media (hover: hover) and (pointer: fine) {
  .sechead:hover {
    border-color: var(--leaf);
  }
}
.v-theme--soft-mint .sechead,
.v-theme--ocean-blue .sechead {
  color: var(--jp); /* these lighter themes use their own text colour, not the warm brown of the original light theme */
}
.v-theme--dark .sechead {
  color: #eef8e4; /* the top bar's colour in dark mode */
}
.sechead .glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--leaf) 18%, transparent);
  font-family: var(--font-jp);
  font-size: 0.8rem;
}
.sechead .name {
  flex: 0 0 auto;
  white-space: nowrap; /* the heading stays on one line; the summary beside it is the one that gives way */
  font-size: 0.9rem;
}
.voicechoices .v-radio {
  min-height: 34px;
}
/* Admin-only sections (Handwriting): a violet bar instead of the green one, so they stand apart. */
.sechead.admin {
  background: color-mix(in srgb, #8e4ec6 20%, var(--paper));
  border-color: color-mix(in srgb, #8e4ec6 42%, var(--paper-edge));
  color: #5b2f86;
}
.sechead.admin[aria-expanded='true'],
.sechead.admin:focus-visible {
  background: color-mix(in srgb, #8e4ec6 30%, var(--paper));
  border-color: #8e4ec6;
}
.sechead.admin .glyph {
  background: color-mix(in srgb, #8e4ec6 26%, transparent);
}
@media (hover: hover) and (pointer: fine) {
  .sechead.admin:hover {
    border-color: #8e4ec6;
  }
}
/* Light mode has its own paper (#fff) for the settings cards */
.warm .sechead.admin {
  background: color-mix(in srgb, #8e4ec6 16%, #fff);
  border-color: color-mix(in srgb, #8e4ec6 38%, #fff);
  color: #4a2a66;
}
.warm .sechead.admin[aria-expanded='true'],
.warm .sechead.admin:focus-visible {
  background: color-mix(in srgb, #8e4ec6 27%, #fff);
  border-color: #8e4ec6;
}
.warm .sechead.admin .glyph {
  background: color-mix(in srgb, #8e4ec6 22%, #fff);
}
.v-theme--dark .sechead.admin {
  color: #f0e4fb;
}
.sechead .sum {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: right;
  font-size: 0.75rem;
  font-weight: 500;
  opacity: 0.75;
  text-transform: none;
}
.stepper {
  display: flex;
  align-items: center;
  gap: 2px;
}
.secs {
  min-width: 54px;
  text-align: center;
  font-weight: 700;
}
.dirs {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  padding: 8px;
}
/* Each direction is a small card that shows how a flashcard will go: the question side, then the answer side. */
.dirpick {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 8px 6px 7px;
  border: 2px solid var(--paper-edge);
  border-radius: 14px;
  background: var(--paper);
  color: inherit;
  opacity: 0.55;
  transform: scale(0.97);
  box-shadow: 0 2px 0 var(--btn-edge-soft-hi);
  transition: opacity 0.18s, transform 0.18s, box-shadow 0.18s, border-color 0.18s;
}
.dirpick.on {
  opacity: 1;
  transform: none;
  border-color: rgb(var(--v-theme-primary));
  box-shadow: 0 4px 0 var(--btn-edge);
}
.dirflags {
  display: flex;
  align-items: center;
  gap: 4px;
}
.dirdemo {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0;
  width: 100%;
}
.mini {
  width: 100%;
  padding: 3px 4px;
  border: 1px solid var(--paper-edge);
  border-radius: 10px;
  text-align: center;
  line-height: 1.2;
  font-size: 0.74rem;
  background: rgb(var(--v-theme-surface));
}
.mini.q {
  font-size: 1rem;
  font-weight: 700;
}
.mini.q.jp {
  color: var(--headword);
}
.mini.a {
  opacity: 0.85;
}
.dirhint {
  font-size: 0.66rem;
  line-height: 1.2;
  text-align: center;
  opacity: 0.8;
}
.dircheck {
  position: absolute;
  top: -9px;
  right: -7px;
  border-radius: 50%;
  background: var(--paper); /* the tick sits on the corner of the card, clear of the flag */
}
/* a long title takes two lines instead of being cut, and the text keeps clear of the switch / stepper beside it */
.soft-card.v-list :deep(.v-list-item-title) {
  white-space: normal;
}
.soft-card.v-list :deep(.v-list-item__append) {
  margin-inline-start: 12px;
}
.wrapsub :deep(.v-list-item-subtitle) {
  white-space: normal; /* the explanation may take two lines instead of being cut */
  -webkit-line-clamp: unset;
}
.samplesrow {
  display: flex;
  align-items: center;
  gap: 8px;
}
.samplesrow .secs {
  margin-right: auto;
}
/* the four themes: a 2 x 2 grid, so every name fits on a phone; on a wide screen they sit in one short row
   instead of stretching across the whole card */
.themegrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px; /* the app's 8px rhythm */
  padding: 0 16px 12px;
  max-width: 520px;
}
@media (min-width: 700px) {
  .themegrid {
    grid-template-columns: repeat(4, minmax(0, 1fr));
    max-width: 820px; /* four short buttons at the left; the page itself is still full width */
  }
}
/* The strictness buttons would otherwise run across the whole window. */
.strictness {
  max-width: 520px;
}
/* Each theme button shows its own theme's colours, whatever theme is active: the chosen one is a solid
   3D button in that theme's colour, the others a pale tint of it. Each button sets --tbf (fill), --tbi
   (ink on the fill), --tbe (3D edge), --tbp / --tbt / --tbs (pale fill, text and edge) and --tbh (pale
   fill under the mouse). */
.themebtn {
  height: 36px !important;
  text-transform: none;
  justify-content: flex-start;
  background: var(--tbp) !important;
  color: var(--tbt) !important;
  box-shadow: 0 2px 0 var(--tbs) !important;
  transition: background 0.15s ease, box-shadow 0.12s ease, transform 0.12s ease;
}
.themebtn[aria-pressed='true'] {
  background: var(--tbf) !important;
  color: var(--tbi) !important;
  box-shadow: 0 4px 0 var(--tbe) !important;
}
@media (hover: hover) and (pointer: fine) {
  .themebtn:not([aria-pressed='true']):hover {
    background: var(--tbh) !important;
    box-shadow: 0 1px 0 var(--tbs) !important;
    transform: translateY(1px);
  }
  .themebtn[aria-pressed='true']:hover {
    box-shadow: 0 2px 0 var(--tbe) !important;
    transform: translateY(2px);
  }
}
.themebtn:active {
  box-shadow: 0 0 0 transparent !important;
  transform: translateY(2px);
}
/* Light: the original green theme. */
.tb-light {
  --tbf: #5db82f; --tbi: #1c2e1d; --tbe: #3f8a1f;
  --tbp: #e7f5d9; --tbt: #2f6a1a; --tbs: rgba(63, 122, 38, 0.35); --tbh: #d4f5c2;
}
/* Dark: a deep teal chip with mint ink, so it reads as the night theme even on a light page. */
.tb-dark {
  --tbf: #172d2d; --tbi: #a1ddb5; --tbe: #0b1717;
  --tbp: #e0e6e8; --tbt: #24383a; --tbs: rgba(23, 45, 45, 0.3); --tbh: #d3dcde;
}
/* Soft Mint: the softer green palette. */
.tb-mint {
  --tbf: #397d58; --tbi: #fff; --tbe: #286344;
  --tbp: #e1f1e6; --tbt: #286344; --tbs: rgba(40, 99, 68, 0.28); --tbh: #d2e7db;
}
/* Ocean Blue: the blue palette. */
.tb-ocean {
  --tbf: #285b91; --tbi: #fff; --tbe: #1f4b7a;
  --tbp: #dfeaf6; --tbt: #285b91; --tbs: rgba(31, 75, 122, 0.28); --tbh: #cfe1f4;
}
</style>

<template>
  <TopBar :title="t('set.title')" back />

  <v-container fluid class="px-3 pt-1" :class="{ 'settings-page': true, warm: settings.theme === 'light' }">
    <button type="button" class="sechead" :data-tip="t('tip.section')" :aria-expanded="open.size" @click="open.size = !open.size">
      <span class="glyph">字</span><span class="name">{{ t('set.fontSize') }}</span><span class="sum" />
      <v-icon :icon="open.size ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" />
    </button>
    <v-expand-transition>
    <div v-show="open.size" class="soft-card pa-4 mb-3">
      <CardTextEditor />
    </div>
    </v-expand-transition>

    <button type="button" class="sechead" :data-tip="t('tip.section')" :aria-expanded="open.direction" @click="open.direction = !open.direction">
      <span class="glyph">向</span><span class="name">{{ directionSummary }}</span><span class="sum" />
      <v-icon :icon="open.direction ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" />
    </button>
    <v-expand-transition>
    <!-- the chosen direction is a lit card with a tick, the other one is faded -->
    <div v-show="open.direction" class="soft-card dirs mb-3" role="radiogroup">
      <button type="button" role="radio" class="dirpick" :class="{ on: settings.direction === 'forward' }" :aria-checked="settings.direction === 'forward'" :aria-label="t('deck.dirForward')" @click="settings.direction = 'forward'">
        <v-icon v-if="settings.direction === 'forward'" class="dircheck" icon="mdi-check-circle" color="primary" size="20" />
        <span class="dirflags"><Flag country="jp" /><v-icon icon="mdi-arrow-right" size="18" /><Flag country="vn" /></span>
        <span class="dirdemo">
          <span class="mini q jp">香り</span>
          <v-icon icon="mdi-chevron-down" size="16" color="primary" />
          <span class="mini a">mùi thơm</span>
        </span>
        <span class="dirhint">{{ t('set.dirForwardHint') }}</span>
      </button>
      <button type="button" role="radio" class="dirpick" :class="{ on: settings.direction === 'reverse' }" :aria-checked="settings.direction === 'reverse'" :aria-label="t('deck.dirReverse')" @click="settings.direction = 'reverse'">
        <v-icon v-if="settings.direction === 'reverse'" class="dircheck" icon="mdi-check-circle" color="primary" size="20" />
        <span class="dirflags"><Flag country="vn" /><v-icon icon="mdi-arrow-right" size="22" /><Flag country="jp" /></span>
        <span class="dirdemo">
          <span class="mini q">mùi thơm</span>
          <v-icon icon="mdi-chevron-down" size="16" color="primary" />
          <span class="mini a jp">香り</span>
        </span>
        <span class="dirhint">{{ t('set.dirReverseHint') }}</span>
      </button>
    </div>
    </v-expand-transition>

    <button type="button" class="sechead" :data-tip="t('tip.section')" :aria-expanded="open.display" @click="open.display = !open.display">
      <span class="glyph">示</span><span class="name">{{ t('set.display') }}</span><span class="sum" />
      <v-icon :icon="open.display ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" />
    </button>
    <v-expand-transition>
    <v-list v-show="open.display" class="soft-card pa-0 mb-3" lines="two">
      <v-list-item :title="t('set.showReading')" :subtitle="t('set.showReadingSub')">
        <template #prepend><v-avatar color="info" variant="tonal" size="38"><v-icon icon="mdi-eye-outline" /></v-avatar></template>
        <template #append><v-switch v-model="settings.showReading" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.studyInOrder')" :subtitle="t('set.studyInOrderSub')" class="wrapsub">
        <template #prepend><v-avatar color="primary" variant="tonal" size="38"><v-icon icon="mdi-sort-variant" /></v-avatar></template>
        <template #append><v-switch v-model="settings.studyInOrder" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.studyListen')" :subtitle="t('set.studyListenSub')" class="wrapsub" data-testid="study-listen-row">
        <template #prepend><v-avatar color="primary" variant="tonal" size="38"><v-icon icon="mdi-headphones" /></v-avatar></template>
        <template #append><v-switch v-model="settings.studyListen" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <!-- the choices on a row of their own, like New words a day -->
      <div v-if="settings.studyListen" class="px-4 pb-3">
        <v-btn-toggle v-model="settings.listenAsk" mandatory density="comfortable" color="primary" variant="outlined" divided class="w-100 strictness askkind" :aria-label="t('set.listenAsk')" data-testid="set-listen-ask">
          <v-btn v-for="a in LISTEN_ASKS" :key="a" :value="a" size="small" class="flex-grow-1">{{ t(`listen.kind.${a}`) }}</v-btn>
        </v-btn-toggle>
      </div>
      <v-divider />
      <v-list-item :title="t('set.srs')" :subtitle="t('set.srsSub')" class="wrapsub">
        <template #prepend><v-avatar color="success" variant="tonal" size="38"><v-icon icon="mdi-calendar-clock" /></v-avatar></template>
        <template #append><v-switch v-model="settings.srsEnabled" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <!-- "Study today": New words a day, only with SRS on (the choices on a row of their own, like the daily goal) -->
      <template v-if="settings.srsEnabled">
        <v-list-item :title="t('set.newPerDay')" :subtitle="t('set.newPerDaySub')" class="wrapsub">
          <template #prepend><v-avatar color="success" variant="tonal" size="38"><v-icon icon="mdi-sprout" /></v-avatar></template>
        </v-list-item>
        <div class="px-4 pb-3">
          <v-btn-toggle v-model="settings.newPerDay" mandatory density="comfortable" color="primary" variant="outlined" divided class="w-100 strictness" data-testid="new-per-day">
            <v-btn v-for="n in NEW_PER_DAY" :key="n" :value="n" size="small" class="flex-grow-1">{{ n === 0 ? t('set.goalOff') : n }}</v-btn>
          </v-btn-toggle>
        </div>
      </template>
      <v-divider />
      <!-- the choices on a row of their own under the text, like the stroke strictness -->
      <v-list-item :title="t('set.goal')" :subtitle="t('set.goalSub')" class="wrapsub">
        <template #prepend><v-avatar color="success" variant="tonal" size="38"><v-icon icon="mdi-flag-checkered" /></v-avatar></template>
      </v-list-item>
      <div class="px-4 pb-3">
        <v-btn-toggle v-model="settings.dailyGoal" mandatory density="comfortable" color="primary" variant="outlined" divided class="w-100 strictness" data-testid="daily-goal">
          <v-btn v-for="g in DAILY_GOALS" :key="g" :value="g" size="small" class="flex-grow-1">{{ g === 0 ? t('set.goalOff') : g }}</v-btn>
        </v-btn-toggle>
      </div>
      <v-divider />
      <v-list-item :title="t('set.showMeaning')" :subtitle="t('set.showMeaningSub')">
        <template #prepend><v-avatar color="primary" variant="tonal" size="38"><v-icon icon="mdi-translate" /></v-avatar></template>
        <template #append><v-switch v-model="settings.showMeaning" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.showHanViet')" :subtitle="t('set.showHanVietSub')">
        <template #prepend><v-avatar color="teal" variant="tonal" size="38"><v-icon icon="mdi-ideogram-cjk" /></v-avatar></template>
        <template #append><v-switch v-model="settings.showHanViet" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.showEnglish')" :subtitle="t('set.showEnglishSub')">
        <template #prepend><v-avatar color="info" variant="tonal" size="38"><v-icon icon="mdi-alpha-e-box-outline" /></v-avatar></template>
        <template #append><v-switch v-model="settings.showEnglish" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.testInstant')" :subtitle="t('set.testInstantSub')" class="wrapsub">
        <template #prepend><v-avatar color="warning" variant="tonal" size="38"><v-icon icon="mdi-school-outline" /></v-avatar></template>
        <template #append><v-switch v-model="settings.testInstantCheck" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.theme')" :subtitle="t('set.themeSub')" class="wrapsub">
        <template #prepend><v-avatar color="secondary" variant="tonal" size="38"><v-icon icon="mdi-palette-outline" /></v-avatar></template>
      </v-list-item>
      <div class="themegrid">
        <v-btn class="themebtn tb-light" prepend-icon="mdi-white-balance-sunny" :aria-pressed="settings.theme === 'light'" @click="settings.theme = 'light'">{{ t('set.themeLight') }}</v-btn>
        <v-btn class="themebtn tb-dark" prepend-icon="mdi-weather-night" :aria-pressed="settings.theme === 'dark'" @click="settings.theme = 'dark'">{{ t('set.themeDark') }}</v-btn>
        <v-btn class="themebtn tb-mint" prepend-icon="mdi-leaf" :aria-pressed="settings.theme === 'soft-mint'" @click="settings.theme = 'soft-mint'">{{ t('set.themeMint') }}</v-btn>
        <v-btn class="themebtn tb-ocean" prepend-icon="mdi-waves" :aria-pressed="settings.theme === 'ocean-blue'" @click="settings.theme = 'ocean-blue'">{{ t('set.themeOcean') }}</v-btn>
      </div>
      <v-divider />
      <!-- the app language: icon and "Language" on the left, the two flags at the right end (web and phone alike) -->
      <v-divider class="webonly" />
      <v-list-item class="webonly" :title="t('set.showTooltips')" :subtitle="t('set.showTooltipsSub')">
        <template #prepend><v-avatar color="primary" variant="tonal" size="38"><v-icon icon="mdi-tooltip-text-outline" /></v-avatar></template>
        <template #append><v-switch v-model="settings.showTooltips" color="primary" hide-details density="compact" /></template>
      </v-list-item>
      <v-divider />
      <v-list-item class="langrow" :title="t('set.language')">
        <template #prepend><v-avatar color="teal" variant="tonal" size="38"><v-icon icon="mdi-translate" /></v-avatar></template>
        <template #append>
        <div class="langflags" role="radiogroup" :aria-label="t('set.language')">
            <button type="button" role="radio" class="langpick" :class="{ on: settings.language === 'vi' }" :aria-checked="settings.language === 'vi'" :aria-label="t('flag.vn')" @click="settings.language = 'vi'"><Flag country="vn" :size="46" /></button>
            <button type="button" role="radio" class="langpick" :class="{ on: settings.language === 'en' }" :aria-checked="settings.language === 'en'" :aria-label="t('flag.us')" @click="settings.language = 'en'"><Flag country="us" :size="46" /></button>
          </div>
        </template>
      </v-list-item>
    </v-list>
    </v-expand-transition>

    <button type="button" class="sechead" :data-tip="t('tip.section')" :aria-expanded="open.auto" @click="open.auto = !open.auto">
      <span class="glyph">自</span><span class="name">{{ t('set.auto') }}</span><span class="sum" />
      <v-icon :icon="open.auto ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" />
    </button>
    <v-expand-transition>
    <v-list v-show="open.auto" class="soft-card pa-0 mb-3" lines="two">
      <v-list-item :title="t('set.autoFront')" :subtitle="t('set.autoFrontSub')">
        <template #append>
          <div class="stepper">
            <v-btn icon="mdi-minus" variant="text" size="small" :aria-label="t('set.autoFront') + ' −'" :disabled="settings.autoFrontSec <= AUTO_MIN_SEC" @click="bump('autoFrontSec', -1)" />
            <span class="secs" data-testid="auto-front">{{ t('set.seconds', { n: settings.autoFrontSec }) }}</span>
            <v-btn icon="mdi-plus" variant="text" size="small" :aria-label="t('set.autoFront') + ' +'" :disabled="settings.autoFrontSec >= AUTO_MAX_SEC" @click="bump('autoFrontSec', 1)" />
          </div>
        </template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.autoBack')" :subtitle="t('set.autoBackSub')">
        <template #append>
          <div class="stepper">
            <v-btn icon="mdi-minus" variant="text" size="small" :aria-label="t('set.autoBack') + ' −'" :disabled="settings.autoBackSec <= AUTO_MIN_SEC" @click="bump('autoBackSec', -1)" />
            <span class="secs" data-testid="auto-back">{{ t('set.seconds', { n: settings.autoBackSec }) }}</span>
            <v-btn icon="mdi-plus" variant="text" size="small" :aria-label="t('set.autoBack') + ' +'" :disabled="settings.autoBackSec >= AUTO_MAX_SEC" @click="bump('autoBackSec', 1)" />
          </div>
        </template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.listAuto')" :subtitle="t('set.listAutoSub')" class="wrapsub">
        <template #append>
          <div class="stepper">
            <v-btn icon="mdi-minus" variant="text" size="small" :aria-label="t('set.listAuto') + ' −'" :disabled="settings.listAutoSec <= AUTO_MIN_SEC" @click="bump('listAutoSec', -1)" />
            <span class="secs" data-testid="list-auto">{{ t('set.seconds', { n: settings.listAutoSec }) }}</span>
            <v-btn icon="mdi-plus" variant="text" size="small" :aria-label="t('set.listAuto') + ' +'" :disabled="settings.listAutoSec >= AUTO_MAX_SEC" @click="bump('listAutoSec', 1)" />
          </div>
        </template>
      </v-list-item>
      <v-divider />
      <v-list-item :title="t('set.autoSpeak')" :subtitle="t('set.autoSpeakSub')">
        <template #append><v-switch v-model="settings.autoSpeak" color="primary" hide-details density="compact" :aria-label="t('set.autoSpeak')" /></template>
      </v-list-item>
    </v-list>
    </v-expand-transition>

    <!-- admin only: handwriting practice and the samples kept on this device -->
    <template v-if="me.admin">
    <button type="button" class="sechead admin" :data-tip="t('tip.section')" :aria-expanded="open.write" @click="open.write = !open.write">
      <span class="glyph">書</span><span class="name">{{ t('set.write') }}</span><span class="sum" />
      <v-icon :icon="open.write ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" />
    </button>
    <v-expand-transition>
    <v-list v-show="open.write" class="soft-card pa-0 mb-3" lines="two">
      <!-- the choices sit on a row of their own under the text: beside it they squeezed the title to "How strictly st..." on a phone -->
      <v-list-item :title="t('set.strictness')" :subtitle="t('set.strictnessSub')" class="wrapsub" />
      <div class="px-4 pb-3">
        <v-btn-toggle v-model="settings.strokeStrictness" mandatory density="comfortable" color="primary" variant="outlined" divided class="w-100 strictness" data-testid="stroke-strictness">
          <v-btn value="strict" size="small" class="flex-grow-1" prepend-icon="mdi-shield-check-outline">{{ t('set.strict') }}</v-btn>
          <v-btn value="normal" size="small" class="flex-grow-1" prepend-icon="mdi-shield-half-full">{{ t('set.normal') }}</v-btn>
          <v-btn value="loose" size="small" class="flex-grow-1" prepend-icon="mdi-shield-outline">{{ t('set.loose') }}</v-btn>
        </v-btn-toggle>
      </div>
      <v-divider />
      <v-list-item :title="t('set.samples')" :subtitle="t('set.samplesSub')" class="wrapsub" />
      <div class="samplesrow px-4 pb-3">
        <span class="secs" data-testid="stroke-samples">{{ t('set.samplesN', { n: sampleStats.count }) }}</span>
        <v-btn variant="tonal" size="small" prepend-icon="mdi-content-copy" :disabled="!sampleStats.count" @click="copySamples">{{ copied ? t('set.copied') : t('set.copy') }}</v-btn>
        <v-btn variant="tonal" size="small" color="error" prepend-icon="mdi-delete-outline" :disabled="!sampleStats.count" @click="clearSamples">{{ t('set.clear') }}</v-btn>
      </div>
    </v-list>
    </v-expand-transition>
    </template>

    <!-- a user the admin lets pick their own voice: only the voices on that list -->
    <template v-if="!me.admin && me.voiceChoose">
      <button type="button" class="sechead" :data-tip="t('tip.section')" :aria-expanded="open.voice" data-testid="my-voice-section" @click="open.voice = !open.voice">
        <span class="glyph">声</span><span class="name">{{ t('set.voiceMyTitle') }}</span><span class="sum" />
        <v-icon :icon="open.voice ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="20" />
      </button>
      <v-expand-transition>
      <div v-show="open.voice" class="soft-card pa-4 mb-3" data-testid="choose-voice">
        <v-list-item :title="t('set.voiceProvider')" :subtitle="t('set.voiceMySub')" class="wrapsub pa-0" />
        <v-radio-group :model-value="me.voiceProvider" :disabled="mySwitching" class="voicechoices px-4 pt-2" hide-details data-testid="my-voice-provider" @update:model-value="switchMyVoice">
          <v-radio v-for="p in me.voiceChoices" :key="p" :value="p" :label="voiceName(p)" color="primary" :data-testid="'my-voice-' + p" />
        </v-radio-group>
        <div v-if="settings.voice == null" class="hint mt-2">{{ t('set.voiceCurrentDefault', { voice: voiceName(me.voiceProvider) }) }}</div>
        <div v-if="me.voiceProvider === 'device'" class="hint mt-2">{{ t('set.voiceDeviceNote') }}</div>
        <div v-else class="hint mt-2">{{ t('set.voiceChooseNote') }}</div>
      </div>
      </v-expand-transition>
    </template>

    <v-alert v-if="pendingResults() > 0" type="warning" variant="tonal" density="compact" icon="mdi-cloud-upload-outline" class="mt-4">
      {{ t('set.pending', { n: pendingResults() }) }}
    </v-alert>
  </v-container>
</template>
