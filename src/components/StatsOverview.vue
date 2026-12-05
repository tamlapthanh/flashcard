<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { api } from '../api';
import { t } from '../i18n';
import { overviewRow, sortOverview, type OverviewRow, type OverviewSort } from '../lib/stats';
import UserStatsSheet from './UserStatsSheet.vue';

/*
 * The admin's "Everybody" tab of the Statistics screen: every user on one line (last day studied, streak, cards today / 7 / 30
 * days, share Learned over 30 days, reviews due now), from GET /api/stats/users (the last 90 days). Tapping a line opens that
 * user's full statistics in the sheet from the bottom (the same one as on the Users screen).
 */
const today = ref('');
const rows = ref<OverviewRow[]>([]);
const loading = ref(false);
const failed = ref(false);
const sort = ref<OverviewSort>('idle');

async function load(): Promise<void> {
  loading.value = true;
  failed.value = false;
  try {
    const r = await api.statsUsers();
    today.value = r.today;
    rows.value = r.users.map((u) => overviewRow(u, r.today));
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(load);

const shown = computed(() => sortOverview(rows.value, sort.value));
const summary = computed(() => ({
  today: rows.value.filter((r) => r.today > 0).length,
  week: rows.value.filter((r) => r.week > 0).length,
  cards: rows.value.reduce((n, r) => n + r.week, 0),
  people: rows.value.length
}));

const lastText = (r: OverviewRow): string =>
  r.daysAgo === null ? t('overview.never') : r.daysAgo === 0 ? t('stats.today') : r.daysAgo === 1 ? t('overview.yesterday') : t('overview.daysAgo', { n: r.daysAgo });

const sheetUser = ref<string | null>(null);
const sheetOpen = ref(false);
function open(r: OverviewRow): void {
  sheetUser.value = r.user;
  sheetOpen.value = true;
}
</script>

<template>
  <div class="overview">
    <v-progress-linear v-if="loading" indeterminate color="primary" />
    <v-alert v-if="failed" type="error" variant="tonal" icon="mdi-alert-circle-outline">
      {{ t('stats.error') }}
      <template #append><v-btn variant="tonal" size="small" :data-tip="t('tip.retry')" @click="load">{{ t('deck.retry') }}</v-btn></template>
    </v-alert>

    <template v-if="!loading && !failed">
      <div class="tiles">
        <div class="paper-card tile" data-testid="overview-today">
          <div class="tlabel">{{ t('overview.studiedToday') }}</div>
          <div class="tvalue">{{ summary.today }}<span class="of">/{{ summary.people }}</span></div>
          <div class="tsub">{{ t('overview.people') }}</div>
        </div>
        <div class="paper-card tile">
          <div class="tlabel">{{ t('overview.studiedWeek') }}</div>
          <div class="tvalue">{{ summary.week }}<span class="of">/{{ summary.people }}</span></div>
          <div class="tsub">{{ t('overview.people') }}</div>
        </div>
        <div class="paper-card tile">
          <div class="tlabel">{{ t('stats.week') }}</div>
          <div class="tvalue">{{ summary.cards }}</div>
          <div class="tsub">{{ t('stats.cards') }}</div>
        </div>
      </div>

      <div class="paper-card panel">
        <div class="headrow">
          <div class="sub"><v-icon icon="mdi-account-multiple-outline" size="16" />{{ t('overview.title') }}</div>
          <v-chip-group v-model="sort" mandatory filter color="primary" :aria-label="t('results.sort')">
            <v-chip value="idle" size="x-small">{{ t('overview.sortIdle') }}</v-chip>
            <v-chip value="week" size="x-small">{{ t('overview.sortWeek') }}</v-chip>
            <v-chip value="name" size="x-small">{{ t('allres.sortName') }}</v-chip>
          </v-chip-group>
        </div>
        <div class="tablewrap">
          <table class="otable">
            <thead>
              <tr>
                <th class="l">{{ t('overview.user') }}</th>
                <th class="l">{{ t('overview.last') }}</th>
                <th>{{ t('overview.streak') }}</th>
                <th>{{ t('stats.today') }}</th>
                <th>{{ t('overview.d7') }}</th>
                <th>{{ t('overview.d30') }}</th>
                <th>{{ t('overview.share') }}</th>
                <th>{{ t('overview.due') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="r in shown"
                :key="r.user"
                tabindex="0"
                :data-testid="`overview-row-${r.user}`"
                :data-tip="t('users.stats')"
                @click="open(r)"
                @keydown.enter.prevent="open(r)"
                @keydown.space.prevent="open(r)"
              >
                <td class="l name">
                  {{ r.user }}
                  <v-icon v-if="r.admin" icon="mdi-shield-account-outline" size="14" class="ml-1" :aria-label="t('overview.admin')" />
                  <v-icon v-if="r.locked" icon="mdi-lock-outline" size="14" color="error" class="ml-1" :aria-label="t('users.statusLocked')" />
                </td>
                <td class="l" :class="{ stale: r.daysAgo === null || r.daysAgo >= 7 }">{{ lastText(r) }}</td>
                <td>{{ r.streak || '–' }}</td>
                <td>{{ r.today || '–' }}</td>
                <td>{{ r.week || '–' }}</td>
                <td>{{ r.month || '–' }}</td>
                <td>{{ r.share === null ? '–' : r.share + '%' }}</td>
                <td :class="{ duecell: r.due > 0 }">{{ r.due || '–' }}</td>
              </tr>
              <tr v-if="shown.length === 0"><td colspan="8" class="l text-medium-emphasis">{{ t('overview.empty') }}</td></tr>
            </tbody>
          </table>
        </div>
        <div class="text-caption text-medium-emphasis">{{ t('overview.note') }}</div>
      </div>
    </template>

    <UserStatsSheet v-model="sheetOpen" :user="sheetUser" />
  </div>
</template>

<style scoped>
/* tiles and panels: the same as the personal statistics (StatsPanel) */
.overview {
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
  border-radius: 18px;
}
.tlabel,
.tsub {
  font-size: 0.75rem;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.tlabel {
  font-weight: 700;
}
.tvalue {
  font-size: 1.9rem;
  font-weight: 700;
  line-height: 1.15;
}
.of {
  font-size: 1rem;
  font-weight: 600;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
}
.panel {
  padding: 12px 14px;
  border-radius: 18px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.headrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 4px 12px;
}
.sub {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.75rem;
  font-weight: 700;
  color: rgb(var(--v-theme-primary));
}
.tablewrap {
  overflow-x: auto; /* a phone scrolls the table sideways; the name column stays readable */
}
.otable {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.875rem;
  font-variant-numeric: tabular-nums;
}
.otable th,
.otable td {
  padding: 7px 8px;
  text-align: end;
  white-space: nowrap;
}
.otable .l {
  text-align: start;
}
.otable th {
  font-size: 0.7rem;
  font-weight: 700;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity));
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.15);
}
.otable tbody tr {
  cursor: pointer;
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.07);
}
.otable tbody tr:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -2px;
}
.otable tbody tr:active {
  background: rgba(var(--v-theme-on-surface), 0.08);
}
@media (hover: hover) and (pointer: fine) {
  .otable tbody tr:hover {
    background: rgba(var(--v-theme-on-surface), 0.05);
  }
}
.name {
  font-weight: 600;
}
.stale {
  color: rgb(var(--v-theme-error));
}
.duecell {
  color: #b8600f; /* the orange of the due counts */
  font-weight: 700;
}
.v-theme--dark .duecell {
  color: #f7a94d;
}
</style>
