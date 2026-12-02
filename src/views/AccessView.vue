<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api, me, type VoiceMode } from '../api';
import TopBar from '../components/TopBar.vue';
import { t } from '../i18n';
import { choiceFromChips, sameChoice, type DeckChoice } from '../lib/access';
import type { UserAccessBody, UserAccessInfo, UserAccessUser } from '../types';

/*
 * Admin: what each user may use — the decks they can see and study, and the extra functions. For now the function is
 * "choose their own voice", and when it is on, the voices they may pick among. A user with no limit sees every deck and has
 * no extra function (the default, so turning this on takes nothing away). A paper drawn on a deck a user may not use, or
 * given to other users, does not appear for them. The server enforces all of it and refuses a non-admin (403).
 */
const data = ref<UserAccessInfo | null>(null);
const drafts = ref<Record<string, UserAccessBody>>({});
const loading = ref(false);
const failed = ref(false);
const saving = ref<string | null>(null);
const saved = ref<string | null>(null);
const failedSave = ref<string | null>(null);

const deckIds = computed(() => (data.value?.decks ?? []).map((d) => d.id));
const voiceModes = computed(() => data.value?.voices ?? []);
const users = computed(() => data.value?.users ?? []);

const voiceName = (p: VoiceMode): string => (p === 'device' ? t('set.voiceDevice') : p === 'google' ? t('set.voiceGoogle') : t('set.voiceElevenlabs'));

async function load(): Promise<void> {
  loading.value = true;
  failed.value = false;
  failedSave.value = null;
  saved.value = null;
  try {
    data.value = await api.access();
    drafts.value = Object.fromEntries(data.value.users.map((u) => [u.user, draftOf(u)]));
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

/* Who is an admin is known only once the server has answered: the list is read then. */
watch(
  () => me.ready,
  (ready) => {
    if (!ready) return;
    if (me.admin) void load();
  },
  { immediate: true }
);

const draftOf = (u: UserAccessUser): UserAccessBody => ({ decks: u.decks, features: { ...u.features }, voices: [...u.voices] });
const current = (u: UserAccessUser): UserAccessBody => drafts.value[u.user] ?? draftOf(u);

const chipsOf = (u: UserAccessUser): string[] => {
  const decks = current(u).decks;
  return decks === null ? deckIds.value : decks;
};
function edit(u: UserAccessUser, patch: Partial<UserAccessBody>): void {
  drafts.value = { ...drafts.value, [u.user]: { ...current(u), ...patch } };
  saved.value = null;
}
const setChips = (u: UserAccessUser, value: unknown): void => {
  const list = Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];
  edit(u, { decks: choiceFromChips(list, deckIds.value) });
};
const setAllDecks = (u: UserAccessUser): void => edit(u, { decks: null });

const chooseVoice = (u: UserAccessUser): boolean => current(u).features.chooseVoice === true;
function toggleVoice(u: UserAccessUser, on: boolean): void {
  // Turning it on with nothing ticked would leave nothing to choose: start from every voice the server offers.
  const voices = on && current(u).voices.length === 0 ? [...voiceModes.value] : current(u).voices;
  edit(u, { features: { ...current(u).features, chooseVoice: on }, voices });
}
function toggleVoiceMode(u: UserAccessUser, mode: string, on: boolean): void {
  const voices = current(u).voices;
  edit(u, { voices: on ? [...new Set([...voices, mode as VoiceMode])] : voices.filter((v) => v !== mode) });
}

const dirty = (u: UserAccessUser): boolean => {
  const a = current(u);
  const b = draftOf(u);
  return !sameChoice(a.decks, b.decks) || (a.features.chooseVoice === true) !== (b.features.chooseVoice === true) || !sameChoice(a.voices, b.voices);
};
const needsVoice = (u: UserAccessUser): boolean => chooseVoice(u) && current(u).voices.length === 0;
const stateText = (u: UserAccessUser): string => {
  if (u.admin) return t('access.everyDeck');
  const decks = current(u).decks;
  if (decks === null) return t('access.everyDeck');
  if (decks.length === 0) return t('access.noDecks');
  return decks.length === 1 ? t('access.one') : t('access.count', { n: decks.length });
};

async function save(u: UserAccessUser): Promise<void> {
  if (saving.value || needsVoice(u)) return;
  const body = current(u);
  saving.value = u.user;
  failedSave.value = null;
  try {
    const savedRow = await api.setAccess(u.user, body);
    data.value = data.value
      ? {
          ...data.value,
          users: data.value.users.map((x) =>
            x.user === u.user
              ? { ...x, decks: savedRow.access.decks, features: savedRow.access.features, voices: savedRow.access.voices }
              : x
          )
        }
      : data.value;
    drafts.value = { ...drafts.value, [u.user]: { decks: savedRow.access.decks, features: { ...savedRow.access.features }, voices: [...savedRow.access.voices] } };
    saved.value = u.user;
  } catch {
    failedSave.value = u.user;
  } finally {
    saving.value = null;
  }
}
</script>

<template>
  <TopBar :title="t('access.title')" back />

  <v-container fluid class="accesspage">
    <v-alert v-if="me.ready && !me.admin" type="info" variant="tonal" density="compact" icon="mdi-lock-outline">{{ t('results.adminOnly') }}</v-alert>

    <template v-else-if="me.ready">
      <div class="paper-card intro text-body-2">{{ t('access.intro') }}</div>
      <v-progress-linear v-if="loading" indeterminate color="primary" class="mb-2" />
      <v-alert v-if="failed" type="error" variant="tonal" icon="mdi-alert-circle-outline">
        {{ t('access.loadFail') }}
        <template #append><v-btn variant="tonal" size="small" :data-tip="t('tip.retry')" @click="load">{{ t('deck.retry') }}</v-btn></template>
      </v-alert>

      <div v-for="u in users" :key="u.user" class="paper-card ucard">
        <div class="uhead">
          <v-icon icon="mdi-account-outline" size="18" color="primary" />
          <span class="uname">{{ u.user }}</span>
          <v-chip v-if="u.admin" size="x-small" variant="tonal" color="warning" prepend-icon="mdi-shield-account-outline">{{ t('access.admin') }}</v-chip>
          <span class="ustate" :class="{ all: !u.admin && current(u).decks === null, none: !u.admin && current(u).decks?.length === 0 }">{{ stateText(u) }}</span>
        </div>

        <div v-if="u.admin" class="text-caption text-medium-emphasis">{{ t('access.adminNote') }}</div>

        <template v-else>
          <!-- 1. decks -->
          <div class="parttitle"><v-icon icon="mdi-cards-outline" size="15" />{{ t('access.decks') }}</div>
          <div class="allrow">
            <v-chip
              size="small"
              :color="current(u).decks === null ? 'primary' : undefined"
              :variant="current(u).decks === null ? 'flat' : 'tonal'"
              prepend-icon="mdi-check-all"
              class="allchip"
              :class="{ 'all-on': current(u).decks === null }"
              @click="setAllDecks(u)"
            >{{ t('access.all') }}</v-chip>
          </div>
          <v-chip-group
            :model-value="chipsOf(u)"
            multiple
            filter
            column
            color="primary"
            class="deckchips"
            @update:model-value="(v: unknown) => setChips(u, v)"
          >
            <v-chip v-for="d in data?.decks ?? []" :key="d.id" :value="d.id" size="small" class="jp">{{ d.name }}</v-chip>
          </v-chip-group>

          <!-- 2. functions -->
          <div class="parttitle mt-2"><v-icon icon="mdi-account-cog-outline" size="15" />{{ t('access.features') }}</div>
          <div class="funrow">
            <v-switch :model-value="chooseVoice(u)" color="primary" density="compact" hide-details inset :aria-label="t('access.chooseVoice')" @update:model-value="(v: unknown) => toggleVoice(u, v === true)" />
            <div class="funlabel">
              <div class="fname">{{ t('access.chooseVoice') }}</div>
              <div class="fsub">{{ t('access.chooseVoiceSub') }}</div>
            </div>
          </div>
          <template v-if="chooseVoice(u)">
            <div class="voicechips">
              <v-chip
                v-for="p in voiceModes"
                :key="p"
                size="small"
                :color="current(u).voices.includes(p) ? 'primary' : undefined"
                :variant="current(u).voices.includes(p) ? 'flat' : 'tonal'"
                :prepend-icon="current(u).voices.includes(p) ? 'mdi-check' : undefined"
                :class="{ 'voice-on': current(u).voices.includes(p) }"
                @click="toggleVoiceMode(u, p, !current(u).voices.includes(p))"
              >{{ voiceName(p) }}</v-chip>
            </div>
            <div v-if="needsVoice(u)" class="hint">{{ t('access.chooseVoiceNeed') }}</div>
          </template>

          <div class="uactions">
            <v-btn variant="flat" color="primary" size="small" class="act3d act3d-green" :loading="saving === u.user" :disabled="!dirty(u) || !!saving || needsVoice(u)" :data-tip="t('access.save')" @click="save(u)">{{ t('access.save') }}</v-btn>
            <span v-if="saved === u.user && !dirty(u)" class="okline"><v-icon icon="mdi-check" size="14" />{{ t('access.saved') }}</span>
          </div>
          <v-alert v-if="failedSave === u.user" type="error" variant="tonal" density="compact" class="mt-2">{{ t('access.fail') }}</v-alert>
        </template>
      </div>
    </template>
  </v-container>
</template>

<style scoped>
.accesspage {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-inline: 12px;
  padding-top: 4px;
  padding-bottom: 16px;
  max-width: 760px;
}
.intro {
  padding: 12px 14px;
  color: var(--jp);
}
.ucard {
  padding: 12px 14px;
}
.uhead {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 8px;
}
.uname {
  font-weight: 700;
  font-size: 1.05rem;
}
.ustate {
  margin-left: auto;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--forest);
}
.ustate.all {
  color: #1f5a99;
}
.ustate.none {
  color: #b13c2c;
}
.parttitle {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 4px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--forest);
}
.allrow {
  margin-top: 6px;
}
.allchip {
  cursor: pointer;
}
.deckchips {
  margin-top: 2px;
}
.funrow {
  display: flex;
  align-items: center;
  gap: 6px;
}
.funrow :deep(.v-switch) {
  flex: 0 0 auto;
  margin-inline: 0;
}
.funlabel {
  min-width: 0;
}
.fname {
  font-weight: 600;
  font-size: 0.9rem;
}
.fsub {
  font-size: 0.72rem;
  color: var(--forest);
}
.voicechips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 6px 0 0 4px;
}
.uactions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
}
.okline {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--leaf);
}
.v-theme--dark .ustate,
.v-theme--dark .parttitle,
.v-theme--dark .fsub {
  color: var(--leaf);
}
.v-theme--dark .ustate.all {
  color: #8fc3f0;
}
.v-theme--dark .ustate.none {
  color: #f0a39a;
}
</style>
