<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { api, me } from '../api';
import DefaultDecksCard from '../components/DefaultDecksCard.vue';
import DefaultVoiceCard from '../components/DefaultVoiceCard.vue';
import EditAccountDialog from '../components/EditAccountDialog.vue';
import TopBar from '../components/TopBar.vue';
import UserAccessSheet from '../components/UserAccessSheet.vue';
import UserStatsSheet from '../components/UserStatsSheet.vue';
import VoiceUsageWidget from '../components/VoiceUsageWidget.vue';
import { t } from '../i18n';
import { effectiveDeckIds } from '../lib/access';
import { isCardFolded, setCardFolded } from '../lib/cardFold';
import { describeLastLogin } from '../lib/lastLogin';
import { settings } from '../settings';
import type { AccessVoice, ManagedUser, UserAccessInfo } from '../types';

/*
 * Admin: the normal login users (admins stay in the server's environment). The list follows the reference layout: three
 * counters, a search box, status filters and rows; the pencil opens the edit page, the key opens the access slide-over.
 */
type Filter = 'all' | 'active' | 'locked';

const route = useRoute();
const router = useRouter();
const data = ref<{ users: ManagedUser[]; admins: string[] } | null>(null);
const access = ref<UserAccessInfo | null>(null);
const loading = ref(false);
const failed = ref(false);
const query = ref('');
const filter = ref<Filter>('all');
/** The list header stays; the icon folds the toolbar and rows away (remembered for this browser). */
const listFolded = ref(isCardFolded('user-list'));
watch(listFolded, (value) => setCardFolded('user-list', value));

const accessOpen = ref(false);
const accessUser = ref<ManagedUser | null>(null);

const accountOpen = ref(false);
const accountUser = ref<ManagedUser | null>(null);

const users = computed(() => data.value?.users ?? []);
const active = computed(() => users.value.filter((u) => !u.locked).length);
const locked = computed(() => users.value.filter((u) => u.locked).length);

/* The deck access of each user, for the "Decks" column: the global defaults (minus the ones taken away) plus their extras. */
const deckCatalog = computed(() => access.value?.decks ?? []);
const deckIds = computed(() => deckCatalog.value.map((d) => d.id));
const defaultDecks = computed(() => access.value?.defaultDecks ?? []);
const deckNames = computed(() => new Map(deckCatalog.value.map((d) => [d.id, d.name] as const)));
const deckIdsByUser = computed(() => {
  const map = new Map<string, string[] | null>();
  for (const row of access.value?.users ?? []) {
    if (row.admin) {
      map.set(row.user, null);
      continue;
    }
    map.set(row.user, effectiveDeckIds(deckIds.value, defaultDecks.value, row.decks, row.features.defaultDecksOff ?? []));
  }
  return map;
});
/** undefined: not loaded yet; null: every deck; []: none; otherwise the deck ids. A user with no row follows the defaults. */
function deckIdsOf(user: ManagedUser): string[] | null | undefined {
  if (!access.value) return undefined;
  return deckIdsByUser.value.get(user.user) ?? effectiveDeckIds(deckIds.value, defaultDecks.value, [], []);
}
/** One chip per deck: violet for a global default, neutral for a deck granted to this person only. */
function deckChipsOf(user: ManagedUser): { id: string; name: string; isDefault: boolean }[] {
  const ids = deckIdsOf(user);
  if (!ids) return [];
  return ids.map((id) => ({ id, name: deckNames.value.get(id) ?? id, isDefault: defaultDecks.value.includes(id) }));
}

const voiceName = (mode: AccessVoice): string =>
  mode === 'device' ? t('set.voiceDevice') : mode === 'google' ? t('set.voiceGoogle') : t('set.voiceElevenlabs');
/** The voices a user may pick: the device voice is always there; the admin adds ElevenLabs / Google. */
function voiceModesOf(user: ManagedUser): AccessVoice[] {
  if (!access.value) return [];
  const row = access.value.users.find((u) => u.user === user.user);
  const granted = row?.voices ?? [];
  return (['elevenlabs', 'google', 'device'] as AccessVoice[]).filter((mode) => mode === 'device' || granted.includes(mode));
}
/** Each voice has its own chip colour: ElevenLabs orange, Google blue, the device voice neutral. */
const voiceChipColor = (mode: AccessVoice): string | undefined =>
  mode === 'elevenlabs' ? 'warning' : mode === 'google' ? 'info' : undefined;
/** The admin's default voice for this person, only when it is still one of their allowed voices. */
function isDefaultVoice(user: ManagedUser, mode: AccessVoice): boolean {
  const row = access.value?.users.find((u) => u.user === user.user);
  return row?.features.defaultVoice === mode && voiceModesOf(user).includes(mode);
}

const shown = computed(() => {
  const q = query.value.trim().toLowerCase();
  return users.value.filter((u) => {
    if (filter.value === 'active' && u.locked) return false;
    if (filter.value === 'locked' && !u.locked) return false;
    return q === '' || u.user.includes(q);
  });
});

const locale = computed(() => (settings.language === 'vi' ? 'vi-VN' : 'en-US'));
function lastLoginText(iso: string | null): string {
  const info = describeLastLogin(iso, new Date(), locale.value);
  if (info.kind === 'never') return t('users.neverLoggedIn');
  if (info.kind === 'today') return t('users.lastLoginToday', { time: info.time });
  if (info.kind === 'yesterday') return t('users.lastLoginYesterday', { time: info.time });
  if (info.kind === 'days') return t('users.lastLoginDays', { n: info.days });
  return info.date;
}

const notice = computed(() => {
  const saved = typeof route.query.saved === 'string' ? route.query.saved : '';
  const deleted = route.query.deleted === '1';
  if (saved) return { kind: 'saved' as const, text: t('users.savedUser', { user: saved }) };
  if (deleted) return { kind: 'deleted' as const, text: t('users.deletedUser') };
  return null;
});

function clearNotice(): void {
  const next = { ...route.query };
  delete next.saved;
  delete next.deleted;
  void router.replace({ path: '/users', query: next });
}

async function load(): Promise<void> {
  loading.value = true;
  failed.value = false;
  try {
    // The access list is only for the Decks column; a failure there must not hide the users.
    const [nextUsers, nextAccess] = await Promise.all([api.users(), api.access().catch(() => null)]);
    data.value = nextUsers;
    access.value = nextAccess;
    openFromQuery();
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

async function loadAccess(): Promise<void> {
  try {
    access.value = await api.access();
  } catch {
    /* the column keeps its previous value (or —) */
  }
}

/* Saving the global defaults changes every no-row user's Decks cell; the rows themselves did not change. */
function onDefaultsSaved(next: string[]): void {
  if (!access.value) return;
  access.value = { ...access.value, defaultDecks: next };
}

watch(
  () => me.ready,
  (ready) => {
    if (ready && me.admin && me.manageUsers) void load();
  },
  { immediate: true }
);

function openFromQuery(): void {
  const name = typeof route.query.access === 'string' ? route.query.access : '';
  if (!name) return;
  const user = users.value.find((u) => u.user === name);
  if (user) {
    accessUser.value = user;
    accessOpen.value = true;
  }
}

watch(
  () => route.query.access,
  () => {
    if (data.value) openFromQuery();
  }
);

/* The study statistics of a user: a sheet from the bottom, like the access panel (the list stays where it was). */
const statsUser = ref<string | null>(null);
const statsOpen = ref(false);
function openStats(user: ManagedUser): void {
  statsUser.value = user.user;
  statsOpen.value = true;
}

function openAccess(user: ManagedUser): void {
  accessUser.value = user;
  accessOpen.value = true;
  if (route.query.access !== user.user) void router.replace({ path: '/users', query: { ...route.query, access: user.user } });
}

function setAccessOpen(value: boolean): void {
  if (value) {
    accessOpen.value = true;
    return;
  }
  closeAccess();
}

function closeAccess(): void {
  accessOpen.value = false;
  accessUser.value = null;
  if (route.query.access !== undefined) {
    const next = { ...route.query };
    delete next.access;
    void router.replace({ path: '/users', query: next });
  }
}

function edit(user: ManagedUser): void {
  void router.push(`/users/${encodeURIComponent(user.user)}`);
}

/* The name link opens the account popup (rename, password, lock, delete); the gear opens the access panel. */
function openAccount(user: ManagedUser): void {
  accountUser.value = user;
  accountOpen.value = true;
}

function onAccountSaved(name: string): void {
  accountOpen.value = false;
  void router.replace({ path: '/users', query: { saved: name } });
  void load();
}

function onAccountDeleted(): void {
  accountOpen.value = false;
  void router.replace({ path: '/users', query: { deleted: '1' } });
  void load();
}
</script>

<template>
  <TopBar :title="t('users.title')" />
  <v-container fluid class="userspage">
    <v-alert v-if="me.ready && !me.admin" type="info" variant="tonal" density="compact" icon="mdi-lock-outline">
      {{ t('results.adminOnly') }}
    </v-alert>
    <v-alert v-else-if="me.ready && !me.manageUsers" type="info" variant="tonal" density="compact" icon="mdi-account-off-outline">
      {{ t('users.unavailable') }}
    </v-alert>

    <template v-else-if="me.ready">
      <v-alert v-if="notice" :type="notice.kind === 'deleted' ? 'info' : 'success'" variant="tonal" density="compact" closable class="notice" @click:close="clearNotice">
        {{ notice.text }}
      </v-alert>

      <VoiceUsageWidget />

      <DefaultDecksCard v-if="access" :decks="access.decks" :defaults="defaultDecks" @saved="onDefaultsSaved" />

      <DefaultVoiceCard v-if="me.admin" />

      <div class="paper-card listcard" :class="{ folded: listFolded }">
        <div class="listhead" data-testid="users-list-title">
          <span class="listtitle">
            <v-icon icon="mdi-account-multiple-outline" size="17" />{{ t('users.listTitle') }}
            <span class="lcount">({{ users.length }})</span>
          </span>
          <v-btn
            icon
            variant="text"
            size="small"
            :aria-expanded="!listFolded"
            :aria-label="t('tip.section')"
            :data-tip="t('tip.section')"
            data-testid="users-list-fold"
            @click="listFolded = !listFolded"
          >
            <v-icon :icon="listFolded ? 'mdi-chevron-down' : 'mdi-chevron-up'" size="20" />
          </v-btn>
        </div>
        <v-expand-transition>
        <div v-show="!listFolded" class="listbody">
        <div class="toolbar">
          <div class="filters">
            <v-chip color="info" :variant="filter === 'all' ? 'flat' : 'tonal'" size="small" data-testid="users-filter-all" @click="filter = 'all'">
              <span class="fdot" aria-hidden="true" />{{ t('users.filterAllLabel') }} <span class="fcount">{{ users.length }}</span>
            </v-chip>
            <v-chip color="success" :variant="filter === 'active' ? 'flat' : 'tonal'" size="small" data-testid="users-filter-active" @click="filter = 'active'">
              <span class="fdot" aria-hidden="true" />{{ t('users.filterActiveLabel') }} <span class="fcount">{{ active }}</span>
            </v-chip>
            <v-chip color="error" :variant="filter === 'locked' ? 'flat' : 'tonal'" size="small" data-testid="users-filter-locked" @click="filter = 'locked'">
              <span class="fdot" aria-hidden="true" />{{ t('users.filterLockedLabel') }} <span class="fcount">{{ locked }}</span>
            </v-chip>
          </div>
          <v-text-field
            v-model="query"
            :placeholder="t('users.searchPlaceholder')"
            :aria-label="t('users.searchPlaceholder')"
            prepend-inner-icon="mdi-magnify"
            variant="outlined"
            density="compact"
            hide-details
            clearable
            class="search"
            data-testid="users-search"
          />
          <v-btn variant="flat" color="primary" class="act3d act3d-green addbtn" prepend-icon="mdi-account-plus-outline" data-testid="users-add" @click="router.push('/users/new')">
            {{ t('users.createUser') }}
          </v-btn>
        </div>

        <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />
        <v-alert v-if="failed" type="error" variant="tonal" icon="mdi-alert-circle-outline" class="mb-2">
          {{ t('users.loadFail') }}
          <template #append><v-btn variant="tonal" size="small" :data-tip="t('tip.retry')" @click="load">{{ t('deck.retry') }}</v-btn></template>
        </v-alert>

        <template v-if="!loading && !failed">
          <div class="utable">
            <div class="uheadrow">
              <span>{{ t('users.colNo') }}</span>
              <span>{{ t('users.colName') }}</span>
              <span>{{ t('users.colStatus') }}</span>
              <span>{{ t('users.colLastLogin') }}</span>
              <span>{{ t('users.colDecks') }}</span>
              <span>{{ t('users.colVoices') }}</span>
              <span class="aright">{{ t('users.colActions') }}</span>
            </div>
            <div v-for="(u, i) in shown" :key="u.user" class="urow" :data-testid="`user-row-${u.user}`">
              <div class="ucell uno">{{ i + 1 }}</div>
              <div class="ucell uname">
                <span class="unum">{{ i + 1 }}</span>
                <button type="button" class="namelink" :title="t('users.editAccount')" :data-testid="`user-name-${u.user}`" @click="openAccount(u)">{{ u.user }}</button>
              </div>
              <div class="ucell ustatus">
                <v-chip v-if="u.locked" size="small" color="error" variant="tonal" prepend-icon="mdi-lock-outline">{{ t('users.statusLocked') }}</v-chip>
                <v-chip v-else size="small" color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">{{ t('users.statusActive') }}</v-chip>
              </div>
              <div class="ucell ulast">{{ lastLoginText(u.lastLoginAt) }}</div>
              <div class="ucell udecks">
                <template v-if="deckIdsOf(u) === undefined">—</template>
                <span v-else-if="deckIdsOf(u) === null" class="dstate">{{ t('access.everyDeck') }}</span>
                <span v-else-if="deckIdsOf(u)!.length === 0" class="dstate">{{ t('access.noDecks') }}</span>
                <v-chip
                  v-for="d in deckChipsOf(u)"
                  :key="d.id"
                  size="small"
                  variant="tonal"
                  :color="d.isDefault ? 'defaultdeck' : undefined"
                  class="dchip"
                >{{ d.name }}</v-chip>
              </div>
              <div class="ucell uvoices">
                <template v-if="!access">—</template>
                <v-chip
                  v-for="mode in voiceModesOf(u)"
                  :key="mode"
                  size="small"
                  variant="tonal"
                  :color="voiceChipColor(mode)"
                  :class="{ 'voice-default': isDefaultVoice(u, mode) }"
                  :append-icon="isDefaultVoice(u, mode) ? 'mdi-star' : undefined"
                  :title="isDefaultVoice(u, mode) ? t('users.defaultVoice') : undefined"
                  class="vchip"
                >{{ voiceName(mode) }}</v-chip>
              </div>
              <div class="ucell uacts">
                <v-btn icon="mdi-chart-box-outline" variant="tonal" size="small" :data-tip="t('users.stats')" :aria-label="t('users.stats')" :data-testid="`user-stats-${u.user}`" @click="openStats(u)" />
                <v-btn icon="mdi-pencil-outline" variant="tonal" size="small" :data-tip="t('users.edit')" :data-testid="`user-edit-${u.user}`" @click="edit(u)" />
                <v-btn icon="mdi-cog-outline" variant="tonal" size="small" :data-tip="t('access.title')" :data-testid="`user-access-${u.user}`" @click="openAccess(u)" />
              </div>
            </div>
          </div>

          <div v-if="shown.length === 0" class="empty">
            <v-icon icon="mdi-account-off-outline" size="28" />
            <span>{{ users.length === 0 ? t('users.empty') : t('users.noMatch') }}</span>
          </div>
          <div class="foot">{{ t('users.showing', { shown: shown.length, total: users.length }) }}</div>
        </template>
        </div>
        </v-expand-transition>
      </div>
    </template>

    <UserStatsSheet v-model="statsOpen" :user="statsUser" />
    <UserAccessSheet :model-value="accessOpen" :user="accessUser" @update:model-value="setAccessOpen" @saved="loadAccess" />
    <EditAccountDialog v-model="accountOpen" :user="accountUser" @saved="onAccountSaved" @deleted="onAccountDeleted" @changed="load" />
  </v-container>
</template>

<style scoped>
.userspage {
  width: 100%;
  padding: 4px 12px 24px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.addbtn {
  flex: 0 0 auto;
  margin-left: auto; /* the create button stays at the far right */
}
.notice {
  margin: 0;
}
.listhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  background: rgba(var(--v-theme-primary), 0.07);
  border-bottom: 1px solid var(--paper-edge);
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--jp);
}
.listtitle {
  display: flex;
  align-items: center;
  gap: 5px;
  min-width: 0;
}
.lcount {
  font-size: 0.8rem;
  font-weight: 600;
  opacity: 0.75;
}
.listhead :deep(.v-btn) {
  flex-shrink: 0;
  margin-right: -6px;
}
.listcard.folded .listhead {
  border-bottom: none;
}
.listbody {
  padding: 10px 14px 8px;
}
.fdot {
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  margin-right: 5px;
  border-radius: 50%;
  background: currentColor;
  opacity: 0.85;
}
.fcount {
  margin-left: 4px;
  font-weight: 700;
}
.listcard {
  padding: 0;
  overflow: hidden;
  background: #fff;
}
.v-theme--dark .listcard {
  background: rgb(var(--v-theme-surface));
}
.toolbar {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.search {
  flex: 1 1 260px;
  max-width: 420px; /* sits right after the Locked filter, on the left */
}
.filters {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.filters .v-chip {
  cursor: pointer;
}
.utable {
  margin-top: 4px;
}
.uheadrow,
.urow {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 100px minmax(120px, 0.8fr) minmax(130px, 1fr) minmax(120px, 0.9fr) 132px; /* the last one holds the three round buttons */
  align-items: center;
  gap: 8px;
}
.uheadrow {
  padding: 6px 10px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: var(--forest);
  background: rgba(var(--v-theme-on-surface), 0.05);
  border-radius: 10px;
}
.urow {
  padding: 9px 10px;
  border-bottom: 1px solid var(--paper-edge);
}
.urow:last-child {
  border-bottom: 0;
}
/* Zebra rows: the header is the first child, so the odd rows are the 2nd, 4th... data rows. */
.utable .urow:nth-child(odd) {
  background: rgba(var(--v-theme-primary), 0.04);
  border-radius: 10px;
}
@media (hover: hover) and (pointer: fine) {
  .urow:hover {
    background: rgba(var(--v-theme-primary), 0.075);
    border-radius: 10px;
  }
}
.uno {
  font-size: 0.85rem;
  font-weight: 600;
  color: var(--forest);
  text-align: center;
}
.uname {
  font-weight: 700;
  font-size: 1.06rem;
  overflow-wrap: anywhere;
}
/* Looks like a link even before hovering: the name opens the account popup. */
.namelink {
  padding: 0;
  border: 0;
  background: none;
  font: inherit;
  font-weight: 700;
  color: var(--forest);
  text-align: left;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 2px;
  cursor: pointer;
  overflow-wrap: anywhere;
  transition: color 0.15s;
}
.namelink:hover {
  color: var(--jp);
  text-decoration-color: currentColor;
}
.namelink:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
  border-radius: 4px;
}
.unum {
  display: none;
}
.ulast {
  font-size: 0.88rem;
  color: var(--forest);
}
.udecks,
.uvoices {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
  font-size: 0.88rem;
  color: var(--forest);
  overflow-wrap: anywhere;
}
.dstate {
  font-size: 0.88rem;
}
.dchip,
.vchip {
  font-weight: 600;
}
/* a long deck name goes on to a second line instead of being cut at the edge of its column */
.dchip {
  max-width: 100%;
  height: auto;
  min-height: 26px;
  padding-block: 3px;
  white-space: normal;
}
.voice-default {
  box-shadow: 0 0 0 1.5px rgba(var(--v-theme-primary), 0.55);
}
.uacts {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
}
.aright {
  text-align: right;
}
.empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 26px 12px;
  color: var(--forest);
  font-size: 0.9rem;
}
.foot {
  padding: 6px 10px 2px;
  font-size: 0.76rem;
  color: var(--forest);
}
@media (max-width: 760px) {
  .addbtn {
    width: 100%;
  }
  .search {
    flex: 1 1 100%;
    max-width: none;
    margin-left: 0;
  }
  .uheadrow {
    display: none;
  }
  .urow {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 8px;
    padding: 10px 4px;
  }
  .uno {
    display: none;
  }
  .uname {
    grid-column: 1;
    grid-row: 1;
  }
  .uname .unum {
    display: inline-block;
    margin-right: 6px;
    font-size: 0.78rem;
    font-weight: 600;
    color: var(--forest);
  }
  .ustatus {
    grid-column: 1;
    grid-row: 2;
  }
  .ulast {
    grid-column: 1;
    grid-row: 3;
    font-size: 0.84rem;
  }
  .udecks {
    grid-column: 1;
    grid-row: 4;
    font-size: 0.84rem;
  }
  .uvoices {
    grid-column: 1;
    grid-row: 5;
    font-size: 0.84rem;
  }
  .uacts {
    grid-column: 2;
    grid-row: 1 / span 5;
    align-self: center;
  }
}
.v-theme--dark .usub,
.v-theme--dark .uno,
.v-theme--dark .uname .unum,
.v-theme--dark .ulast,
.v-theme--dark .udecks,
.v-theme--dark .uvoices,
.v-theme--dark .foot {
  color: var(--leaf);
}
</style>
