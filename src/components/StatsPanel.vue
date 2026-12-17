<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api } from '../api';
import { t } from '../i18n';
import { heatmap, periodSum } from '../lib/stats';
import { missedKanji } from '../lib/strokeMisses';
import { MISS_WHY } from '../lib/strokeWhy';
import KanjiPopup from './KanjiPopup.vue';
import { settings } from '../settings';
import { ANY_DECK } from '../lib/paper';
import { pendingStart, pendingTest } from '../store';
import type { StatsInfo } from '../types';

/*
 * The body of the Statistics screen (StatsView) and of the statistics popup of the Users screen (UserStatsSheet): the streak of days studied in a row, the cards answered today / this week / this month,
 * the activity of the last weeks (one square a day, darker = more cards), the SRS reviews of the next 7 days and the share Learned
 * of each deck. Read from the server each time (GET /api/stats is online only).
 * `user` (admin only): another user's numbers; without it, the signed-in user's own.
 */
const props = defineProps<{ user?: string }>();
const WEEKS = 16;

const otherUser = computed(() => props.user ?? '');
const stats = ref<StatsInfo | null>(null);
const loading = ref(false);
const failed = ref(false);

async function load(): Promise<void> {
  loading.value = true;
  failed.value = false;
  try {
    stats.value = await api.stats(otherUser.value || undefined);
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
watch(otherUser, () => {
  stats.value = null;
  void load();
}, { immediate: true });

const locale = computed(() => (settings.language === 'vi' ? 'vi-VN' : 'en-GB'));
const dateText = (day: string, opts: Intl.DateTimeFormatOptions): string => new Date(day + 'T00:00:00Z').toLocaleDateString(locale.value, { timeZone: 'UTC', ...opts });

const today = computed(() => stats.value?.today ?? '');
const tiles = computed(() => {
  const s = stats.value;
  if (!s) return [];
  const day = periodSum(s.days, s.today, 1);
  const week = periodSum(s.days, s.today, 7);
  const month = periodSum(s.days, s.today, 30);
  return [
    // one's own daily goal (Settings) under today's number
    { key: 'today', label: t('stats.today'), value: day.cards, sub: !otherUser.value && settings.dailyGoal ? t('stats.ofGoal', { n: settings.dailyGoal }) : t('stats.cards') },
    { key: 'week', label: t('stats.week'), value: week.cards, sub: week.cards ? t('stats.learnedShare', { p: week.share }) : t('stats.cards') },
    { key: 'month', label: t('stats.month'), value: month.cards, sub: month.cards ? t('stats.learnedShare', { p: month.share }) : t('stats.cards') }
  ];
});
const hasAnswers = computed(() => (stats.value?.days.length ?? 0) > 0);

const grid = computed(() => (stats.value ? heatmap(stats.value.days, stats.value.today, WEEKS) : []));
/* Monday, Wednesday, Friday on the left of the grid (every other row, so they do not crowd the small squares) */
const rowLabels = computed(() => (grid.value[0] ?? []).map((c, i) => (i % 2 === 0 ? dateText(c.day, { weekday: 'short' }) : '')));
const cellTip = (day: string, cards: number): string => t('stats.cell', { day: dateText(day, { weekday: 'short', day: 'numeric', month: 'short' }), n: cards });

const forecast = computed(() => stats.value?.forecast ?? []);
const forecastMax = computed(() => Math.max(1, ...forecast.value.map((f) => f.count)));
const barTip = (day: string, n: number): string => t('stats.bar', { day: dateText(day, { weekday: 'long', day: 'numeric', month: 'short' }), n });

/* Another user's forecast shows whatever the admin's own SRS switch is (the schedule is kept for everybody). */
const showForecast = computed(() => !!otherUser.value || settings.srsEnabled);
/* The ten hardest words; on one's own statistics a button studies all the hard words at once. */
const hardList = computed(() => stats.value?.hard ?? []);
const router = useRouter();
function studyHard(): void {
  pendingStart.value = { deckId: '', deckName: t('hard.title'), tags: [], statuses: [], hard: true };
  void router.push('/study');
}

/* The pairs of words taken for each other in tests; on one's own statistics a button practises them (a test with the other word
   of the pair always on offer, so the answers count towards leaving this list). */
const mixups = computed(() => stats.value?.mixups ?? []);
const kindText = { meaning: 'test.shortMeaning', listen: 'test.shortListen', reading: 'test.shortReading' } as const;
function practisePairs(): void {
  const pairs = mixups.value.map((m) => ({ ids: m.words.map((w) => w.id), kind: m.kind }));
  pendingTest.value = { deckId: ANY_DECK, deckName: t('mix.title'), tags: [], statuses: [], count: pairs.length * 2, pairs, pairDecks: [...new Set(mixups.value.flatMap((m) => m.words.map((w) => w.deckId)))] };
  void router.push('/test');
}

/* Kanji often written wrong: learned from the handwriting practice on this device, so only on one's own statistics (and offline too). */
const MISSED_SHOWN = 10;
const missed = computed(() => (otherUser.value ? [] : missedKanji.value.slice(0, MISSED_SHOWN)));
const writing = ref<string | null>(null);

const deckRows = computed(() =>
  (stats.value?.decks ?? []).filter((d) => d.total > 0).map((d) => ({ id: d.id, name: d.name, learned: d.learned, total: d.total, percent: Math.round((100 * d.learned) / d.total) }))
);
</script>

<template>
  <div class="statspage">
    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <v-alert v-if="failed" type="error" variant="tonal" icon="mdi-alert-circle-outline">
      {{ t('stats.error') }}
      <template #append><v-btn variant="tonal" size="small" :data-tip="t('tip.retry')" @click="load">{{ t('deck.retry') }}</v-btn></template>
    </v-alert>

    <template v-if="stats">
      <!-- the headline numbers -->
      <div class="tiles">
        <div class="paper-card tile streak" data-testid="stats-streak">
          <div class="tlabel"><v-icon icon="mdi-fire" size="16" />{{ t('stats.streak') }}</div>
          <div class="tvalue">{{ stats.streak.current }}</div>
          <div class="tsub">{{ t('stats.best', { n: stats.streak.best }) }}</div>
        </div>
        <div v-for="x in tiles" :key="x.key" class="paper-card tile" :data-testid="'stats-' + x.key">
          <div class="tlabel">{{ x.label }}</div>
          <div class="tvalue">{{ x.value }}</div>
          <div class="tsub">{{ x.sub }}</div>
        </div>
      </div>
      <div v-if="!hasAnswers" class="paper-card empty text-body-2">{{ t('stats.empty') }}</div>

      <!-- activity: one square a day, Monday to Sunday down, the weeks across (this week on the right) -->
      <div class="paper-card panel">
        <div class="sub"><v-icon icon="mdi-calendar-month-outline" size="16" />{{ t('stats.activity', { n: WEEKS }) }}</div>
        <div class="heat" role="img" :aria-label="t('stats.activity', { n: WEEKS })">
          <div class="rowlabels" aria-hidden="true"><span v-for="(l, i) in rowLabels" :key="i">{{ l }}</span></div>
          <div class="weeks">
            <div v-for="(col, w) in grid" :key="w" class="week">
              <span
                v-for="c in col"
                :key="c.day"
                class="cell"
                :class="['l' + c.level, { future: c.future, today: c.day === today }]"
                :data-tip="c.future ? undefined : cellTip(c.day, c.cards)"
                :aria-label="c.future ? undefined : cellTip(c.day, c.cards)"
              />
            </div>
          </div>
        </div>
        <div class="legend text-caption" aria-hidden="true">
          {{ t('stats.less') }}<span v-for="l in 5" :key="l" class="cell" :class="'l' + (l - 1)" />{{ t('stats.more') }}
        </div>
      </div>

      <!-- SRS: the reviews due on each of the next 7 days (today also holds the overdue ones) -->
      <div class="paper-card panel">
        <div class="sub"><v-icon icon="mdi-calendar-clock" size="16" />{{ t('stats.forecast') }}</div>
        <div v-if="!showForecast" class="text-caption text-medium-emphasis">{{ t('stats.forecastOff') }}</div>
        <div v-else class="bars" data-testid="stats-forecast">
          <div v-for="(f, i) in forecast" :key="f.day" class="barcol" :data-tip="barTip(f.day, f.count)" :aria-label="barTip(f.day, f.count)" role="img">
            <span class="bnum">{{ f.count }}</span>
            <span class="bar" :style="{ height: (f.count ? Math.max(4, (64 * f.count) / forecastMax) : 0) + 'px' }" />
            <span class="bday" :class="{ now: i === 0 }">{{ i === 0 ? t('stats.today') : dateText(f.day, { weekday: 'short' }) }}</span>
          </div>
        </div>
      </div>

      <!-- the hardest words (forgotten again and again), with how often forgotten / remembered -->
      <div v-if="hardList.length" class="paper-card panel" data-testid="stats-hard">
        <div class="headrow">
          <div class="sub hardsub"><v-icon icon="mdi-head-question-outline" size="16" />{{ t('hard.top') }}</div>
          <v-btn v-if="!otherUser" variant="flat" color="primary" size="small" prepend-icon="mdi-play" class="act3d act3d-green" data-testid="stats-hard-study" @click="studyHard">{{ t('hard.study') }}</v-btn>
        </div>
        <div v-for="h in hardList" :key="h.id" class="hardline">
          <span class="jp hw">{{ h.headword }}</span>
          <span v-if="h.reading && h.reading !== h.headword" class="jp rd">{{ h.reading }}</span>
          <span class="mn">{{ h.meaning }}</span>
          <span class="cnt" :title="t('hard.counts', { a: h.again, l: h.learned })">{{ t('hard.counts', { a: h.again, l: h.learned }) }}</span>
        </div>
        <div class="text-caption text-medium-emphasis">{{ t('hard.rule') }}</div>
      </div>

      <!-- the pairs mixed up in tests, the two words one above the other -->
      <div v-if="mixups.length" class="paper-card panel" data-testid="stats-mixups">
        <div class="headrow">
          <div class="sub hardsub"><v-icon icon="mdi-swap-horizontal" size="16" />{{ t('mix.title') }}</div>
          <v-btn v-if="!otherUser" variant="flat" color="primary" size="small" prepend-icon="mdi-play" class="act3d act3d-green" data-testid="stats-mixups-practice" @click="practisePairs">{{ t('mix.practice') }}</v-btn>
        </div>
        <div v-for="m in mixups" :key="m.words.map((w) => w.id).join()" class="hardline pairline">
          <div class="pair">
            <div v-for="w in m.words" :key="w.id" class="pairword">
              <span class="jp hw">{{ w.headword }}</span>
              <span v-if="w.reading && w.reading !== w.headword" class="jp rd">{{ w.reading }}</span>
              <span class="mn"><span v-if="settings.showHanViet && w.hanviet" class="hv">{{ w.hanviet }}</span>{{ w.meaning }}</span>
            </div>
          </div>
          <span class="cnt">{{ t('mix.count', { n: m.count, kind: t(kindText[m.kind]) }) }}</span>
        </div>
        <div class="text-caption text-medium-emphasis">{{ t('mix.rule') }}</div>
      </div>

      <!-- the share Learned of every deck the user may study -->
      <div v-if="deckRows.length" class="paper-card panel">
        <div class="sub"><v-icon icon="mdi-cards-outline" size="16" />{{ t('stats.decks') }}</div>
        <div v-for="d in deckRows" :key="d.id" class="deckline">
          <div class="dname"><span class="jp">{{ d.name }}</span><span class="dnum text-caption">{{ d.learned }}/{{ d.total }} · {{ d.percent }}%</span></div>
          <v-progress-linear :model-value="d.percent" height="4" rounded color="primary" bg-color="surface-variant" />
        </div>
      </div>
    </template>

    <!-- the kanji whose strokes are often refused in the handwriting practice; the pencil writes one again -->
    <div v-if="missed.length && !loading" class="paper-card panel" data-testid="stats-strokes">
      <div class="sub hardsub"><v-icon icon="mdi-pencil-outline" size="16" />{{ t('strokes.often') }}</div>
      <div v-for="k in missed" :key="k.literal" class="hardline strokeline">
        <span class="jp hw">{{ k.literal }}</span>
        <span class="mn">{{ k.strokes.map((s) => t('strokes.oftenOne', { n: s.index + 1, why: t(MISS_WHY[s.reason]).toLowerCase() })).join(' · ') }}</span>
        <v-btn variant="tonal" size="small" color="primary" prepend-icon="mdi-pencil-outline" :aria-label="t('strokes.oftenWrite', { c: k.literal })" @click="writing = k.literal">{{ t('practice.start') }}</v-btn>
      </div>
      <div class="text-caption text-medium-emphasis">{{ t('strokes.oftenRule') }}</div>
    </div>
    <KanjiPopup :literal="writing" practice @close="writing = null" />
  </div>
</template>

<style scoped>
.statspage {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 150px), 1fr));
  gap: 8px;
}
.tile {
  padding: 10px 14px;
  border-radius: 18px; /* the deck cards' radius */
}
.tlabel {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.75rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.tvalue {
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.15;
}
.tsub {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.streak .tlabel {
  color: #b8600f; /* the orange of the due counts */
}
.v-theme--dark .streak .tlabel {
  color: #f7a94d;
}
.panel {
  padding: 12px 14px;
  border-radius: 18px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.empty {
  padding: 16px;
  text-align: center;
  border-radius: 18px;
}
.sub {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  color: var(--leaf); /* the section labels' green: the light theme's primary is too pale for small text */
}

/* the activity squares: one green, lighter to darker (level 0 = no card that day) */
.heat {
  /* 14px squares; on a phone they shrink so that all the weeks fit, today's included */
  --cell: clamp(9px, calc((100vw - 136px) / 16 - 3px), 14px);
  padding: 3px; /* room for the outline around today */
  margin: -3px;
  display: flex;
  gap: 6px;
  overflow-x: auto;
}
.rowlabels,
.week {
  display: grid;
  grid-template-rows: repeat(7, var(--cell));
  gap: 3px;
}
.rowlabels {
  font-size: 0.625rem;
  line-height: var(--cell);
  white-space: nowrap; /* "Thứ 2" */
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.weeks {
  display: flex;
  gap: 3px;
}
.cell {
  display: inline-block;
  width: var(--cell);
  height: var(--cell);
  border-radius: 3px;
}
.cell.l0 {
  background: rgba(var(--v-theme-on-surface), 0.08);
}
.cell.l1 {
  background: color-mix(in srgb, rgb(var(--v-theme-primary)) 30%, transparent);
}
.cell.l2 {
  background: color-mix(in srgb, rgb(var(--v-theme-primary)) 55%, transparent);
}
.cell.l3 {
  background: color-mix(in srgb, rgb(var(--v-theme-primary)) 78%, transparent);
}
.cell.l4 {
  background: rgb(var(--v-theme-primary));
}
.cell.future {
  background: transparent;
}
.cell.today {
  outline: 2px solid rgba(var(--v-theme-on-surface), 0.55);
  outline-offset: 1px;
}
@media (hover: hover) and (pointer: fine) {
  .week .cell:not(.future):hover {
    outline: 2px solid rgb(var(--v-theme-on-surface));
    outline-offset: 1px;
  }
}
.legend {
  display: flex;
  align-items: center;
  gap: 3px;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.legend .cell {
  width: 11px;
  height: 11px;
}

/* the reviews of the coming week: one bar a day, from the baseline */
.bars {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 6px;
  align-items: end;
  max-width: 520px;
}
.barcol {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  min-height: 100px;
  border-radius: 8px;
}
@media (hover: hover) and (pointer: fine) {
  .barcol:hover {
    background: rgba(var(--v-theme-on-surface), 0.05);
  }
}
.bar {
  width: 70%;
  max-width: 28px;
  border-radius: 4px 4px 0 0;
  background: rgb(var(--v-theme-primary));
}
.bnum {
  font-size: 0.75rem;
  font-weight: 600;
}
.bday {
  font-size: 0.6875rem;
  padding-top: 3px;
  border-top: 1px solid rgba(var(--v-theme-on-surface), 0.2);
  width: 100%;
  text-align: center;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.bday.now {
  font-weight: 700;
  color: rgb(var(--v-theme-on-surface));
}

.headrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px 12px;
}
.sub.hardsub {
  color: #c62828; /* the red of the Again marks */
}
.v-theme--dark .sub.hardsub {
  color: #ff8a80;
}
.hardline {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 2px 10px;
  padding-bottom: 4px;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
/* two words of a pair, one above the other, so they are easy to compare; how often on the right */
.pairline {
  flex-wrap: nowrap;
  align-items: center;
}
.pairline .cnt {
  flex-shrink: 0;
}
.pair {
  flex: 1 1 0;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
  overflow-wrap: anywhere;
}
.pairword {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 0 10px;
}
.hv {
  margin-right: 0.5em;
  font-size: 0.8rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--hv);
}
.strokeline {
  align-items: center; /* a button at the end of the row */
}
.strokeline .v-btn {
  margin-left: auto; /* also when it wraps under a long text */
}
.hw {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--headword);
}
.rd {
  font-size: 0.85rem;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.mn {
  flex: 1 1 140px;
  font-size: 0.875rem;
}
.cnt {
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.deckline {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.dname {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  font-size: 0.875rem;
}
.dnum {
  flex-shrink: 0;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
</style>
