<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { api, ApiError } from '../api';
import { t } from '../i18n';
import { effectiveDeckIds, sameChoice, selectedDeckIds, splitSelection } from '../lib/access';
import { describeLastLogin } from '../lib/lastLogin';
import { settings } from '../settings';
import type { AccessVoice, ManagedUser, UserAccessBody, UserAccessFeatures, UserAccessInfo } from '../types';

/*
 * The access editor inside the slide-over: the global default decks (one can be taken away from this person), extra decks,
 * the "choose a voice" function and the voice modes it allows. The server enforces all of it; this saves one user at a time.
 */
const props = defineProps<{ user: ManagedUser; data: UserAccessInfo }>();
const emit = defineEmits<{ close: []; saved: [] }>();
const router = useRouter();

const deckIds = computed(() => props.data.decks.map((d) => d.id));
const defaults = computed(() => props.data.defaultDecks ?? []);
/* The device voice is always allowed and starts ticked; the admin only adds the paid providers. */
const voiceModes = computed(() => props.data.voices);

const withDevice = (voices: AccessVoice[]): AccessVoice[] => [...new Set<AccessVoice>([...voices, 'device'])];
const cloneFeatures = (features: UserAccessFeatures): UserAccessFeatures => ({
  ...(features.chooseVoice === undefined ? {} : { chooseVoice: features.chooseVoice }),
  ...(features.defaultVoice === undefined ? {} : { defaultVoice: features.defaultVoice }),
  ...(features.defaultDecksOff ? { defaultDecksOff: [...features.defaultDecksOff] } : {})
});

function found(): UserAccessBody {
  const row = props.data.users.find((u) => u.user === props.user.user);
  if (!row) return { decks: [], features: {}, voices: ['device'] }; // no row: the global defaults only
  const features = cloneFeatures(row.features);
  if (row.decks === null) delete features.defaultDecksOff; // "every deck" ignores the exclusions
  return { decks: row.decks, features, voices: withDevice(row.voices) };
}
const clone = (v: UserAccessBody): UserAccessBody => ({ decks: v.decks === null ? null : [...v.decks], features: cloneFeatures(v.features), voices: [...v.voices] });
/* A stored default voice that is no longer granted (or a provider whose key was removed) is treated as "use the app default". */
const withFeature = (v: UserAccessBody): UserAccessBody => {
  const voices = withDevice(v.voices);
  const features: UserAccessFeatures = { ...cloneFeatures(v.features), chooseVoice: true };
  if (features.defaultVoice && !voices.includes(features.defaultVoice)) delete features.defaultVoice;
  return { ...clone(v), voices, features };
};

/* The device voice is there for every user, so it is part of the baseline: merely opening the panel is not a change.
   Ticking a provider (or changing the decks) is what makes it dirty. */
const baseline = ref<UserAccessBody>(withFeature(found()));
const draft = ref<UserAccessBody>(clone(baseline.value));
const saving = ref(false);
const saved = ref(false);
const error = ref('');

watch(
  () => [props.user.user, props.data] as const,
  () => {
    baseline.value = withFeature(found());
    draft.value = clone(baseline.value);
    saved.value = false;
    error.value = '';
  }
);

const off = computed(() => draft.value.features.defaultDecksOff ?? []);
/** null = every deck; otherwise the decks this person may use (defaults minus the ones taken away, plus the extras). */
const effective = computed(() => effectiveDeckIds(deckIds.value, defaults.value, draft.value.decks, off.value));
const isDeckChosen = (id: string): boolean => effective.value === null || effective.value.includes(id);
const isDefault = (id: string): boolean => defaults.value.includes(id);
const allDecksSelected = computed(() => deckIds.value.length > 0 && deckIds.value.every(isDeckChosen));
const dirty = computed(
  () =>
    !sameChoice(draft.value.decks, baseline.value.decks) ||
    !sameChoice(off.value, baseline.value.features.defaultDecksOff ?? []) ||
    draft.value.features.defaultVoice !== baseline.value.features.defaultVoice ||
    (draft.value.features.chooseVoice === true) !== (baseline.value.features.chooseVoice === true) ||
    !sameChoice(draft.value.voices, baseline.value.voices)
);

const stateText = computed(() => {
  if (effective.value === null || allDecksSelected.value) return t('access.everyDeck');
  if (effective.value.length === 0) return t('access.noDecks');
  return effective.value.length === 1 ? t('access.one') : t('access.count', { n: effective.value.length });
});

const voiceName = (p: AccessVoice): string => (p === 'device' ? t('set.voiceDevice') : p === 'google' ? t('set.voiceGoogle') : t('set.voiceElevenlabs'));

const lastLogin = computed(() => {
  const info = describeLastLogin(props.user.lastLoginAt, new Date(), settings.language === 'vi' ? 'vi-VN' : 'en-US');
  if (info.kind === 'never') return t('users.neverLoggedIn');
  if (info.kind === 'today') return t('users.lastLoginToday', { time: info.time });
  if (info.kind === 'yesterday') return t('users.lastLoginYesterday', { time: info.time });
  if (info.kind === 'days') return t('users.lastLoginDays', { n: info.days });
  return info.date;
});

function touch(): void {
  saved.value = false;
  error.value = '';
}
/** Store a ticked set as extra decks plus the defaults taken away. */
function setSelection(selected: string[]): void {
  const next = splitSelection(selected, defaults.value, deckIds.value);
  const features = { ...draft.value.features };
  if (next.defaultDecksOff.length > 0) features.defaultDecksOff = next.defaultDecksOff;
  else delete features.defaultDecksOff;
  draft.value = { ...draft.value, decks: next.decks, features };
  touch();
}
/* One deck at a time: unticking a default takes it away for this person only; unticking an extra removes the extra. */
function toggleDeck(id: string): void {
  const current = selectedDeckIds(deckIds.value, defaults.value, draft.value.decks, off.value);
  setSelection(current.includes(id) ? current.filter((x) => x !== id) : [...current, id]);
}
/* A toggle: from "every deck" it clears the choice (no deck), and from anything else it selects every deck again. */
function setAllDecks(): void {
  setSelection(allDecksSelected.value ? [] : [...deckIds.value]);
}
/* Back to the global defaults for this person: no extra decks and no default taken away. */
function useDefaults(): void {
  const features = { ...draft.value.features };
  delete features.defaultDecksOff;
  draft.value = { ...draft.value, decks: [], features };
  touch();
}
function toggleVoiceMode(mode: AccessVoice, on: boolean): void {
  if (mode === 'device') return; // always on: the phone's own voice costs nothing and does not need granting
  const voices = on ? [...new Set([...draft.value.voices, mode])] : draft.value.voices.filter((v) => v !== mode);
  const features = { ...draft.value.features, chooseVoice: true };
  if (!on && features.defaultVoice === mode) delete features.defaultVoice; // the default must stay an allowed voice
  draft.value = { ...draft.value, features, voices };
  touch();
}

/* The per-person default: one of the voices granted here (or device), or none = follow the app default. */
const defaultVoice = computed(() => draft.value.features.defaultVoice);
const defaultVoiceChoices = computed(() => (['elevenlabs', 'google', 'device'] as AccessVoice[]).filter((mode) => draft.value.voices.includes(mode)));
function setDefaultVoice(mode: AccessVoice | null): void {
  const features = { ...draft.value.features };
  if (mode === null || !draft.value.voices.includes(mode)) delete features.defaultVoice;
  else features.defaultVoice = mode;
  draft.value = { ...draft.value, features };
  touch();
}

function messageFor(e: unknown): string {
  if (e instanceof ApiError && e.status === 404) return t('users.missing');
  if (e instanceof ApiError && e.status === 403) return t('results.adminOnly');
  return t('users.fail');
}

async function save(): Promise<void> {
  if (saving.value || !dirty.value) return;
  saving.value = true;
  error.value = '';
  try {
    // A stable order in the stored list: the paid providers first, the device last.
    const voices = (['elevenlabs', 'google', 'device'] as AccessVoice[]).filter((mode) => draft.value.voices.includes(mode));
    const features: UserAccessFeatures = { chooseVoice: true };
    if (defaultVoice.value) features.defaultVoice = defaultVoice.value;
    if (draft.value.decks !== null && off.value.length > 0) features.defaultDecksOff = [...off.value];
    const result = await api.setAccess(props.user.user, { decks: draft.value.decks, features, voices });
    baseline.value = withFeature({ decks: result.access.decks, features: cloneFeatures(result.access.features), voices: [...result.access.voices] });
    draft.value = clone(baseline.value);
    saved.value = true;
    emit('saved');
  } catch (e) {
    error.value = messageFor(e);
  } finally {
    saving.value = false;
  }
}

function editUser(): void {
  void router.push(`/users/${encodeURIComponent(props.user.user)}`);
}

defineExpose({ isDirty: () => dirty.value });
</script>

<template>
  <div class="editor">
    <div class="ehead">
      <div class="etitle">{{ t('access.title') }} (<span class="euser">{{ user.user }}</span>)</div>
      <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('users.cancel')" data-testid="access-close" @click="emit('close')" />
    </div>

    <div class="ebody">
      <div class="summary">
        <div class="srow">
          <v-chip v-if="user.locked" size="small" color="error" variant="tonal" prepend-icon="mdi-lock-outline">{{ t('users.statusLocked') }}</v-chip>
          <v-chip v-else size="small" color="success" variant="tonal" prepend-icon="mdi-check-circle-outline">{{ t('users.statusActive') }}</v-chip>
          <span class="slast">{{ t('users.lastLogin') }}: {{ lastLogin }}</span>
        </div>
        <v-btn
          variant="tonal"
          color="primary"
          size="small"
          prepend-icon="mdi-pencil-outline"
          class="editlink"
          :title="t('users.editAccountHint')"
          data-testid="access-edit-account"
          @click="editUser"
        >{{ t('users.editAccount') }}</v-btn>
      </div>

      <div class="section">
        <div class="parttitle"><v-icon icon="mdi-cards-outline" size="15" />{{ t('access.decks') }}<span class="count">{{ data.decks.length }}</span></div>
        <div class="allrow">
          <v-chip
            size="small"
            :color="allDecksSelected ? 'primary' : undefined"
            :variant="allDecksSelected ? 'flat' : 'outlined'"
            prepend-icon="mdi-check-all"
            class="allchip"
            :class="{ 'all-on': allDecksSelected }"
            data-testid="access-all-decks"
            @click="setAllDecks"
          >{{ t('access.all') }}</v-chip>
          <span class="state" :class="{ none: effective !== null && effective.length === 0 }">{{ stateText }}</span>
          <v-btn variant="text" size="small" class="usdef" data-testid="access-use-defaults" @click="useDefaults">{{ t('access.useDefaults') }}</v-btn>
        </div>
        <div class="deckchips" data-testid="access-decks">
          <v-chip
            v-for="d in data.decks"
            :key="d.id"
            size="small"
            class="jp deckchip"
            :class="{ chosen: isDeckChosen(d.id), defaultdeck: isDefault(d.id) }"
            :color="isDefault(d.id) ? 'defaultdeck' : isDeckChosen(d.id) ? 'primary' : undefined"
            :variant="isDeckChosen(d.id) ? 'flat' : 'outlined'"
            :prepend-icon="isDeckChosen(d.id) ? 'mdi-check' : undefined"
            :append-icon="isDefault(d.id) ? 'mdi-star-outline' : undefined"
            :title="isDefault(d.id) ? t('access.defaultDeck') : undefined"
            @click="toggleDeck(d.id)"
          >{{ d.name }}</v-chip>
        </div>
      </div>

      <div class="section">
        <div class="parttitle"><v-icon icon="mdi-account-voice" size="15" />{{ t('access.voicesTitle') }}</div>
        <div class="voicechips">
          <v-chip
            v-for="p in voiceModes"
            :key="p"
            size="small"
            :color="draft.voices.includes(p) ? 'primary' : undefined"
            :variant="draft.voices.includes(p) ? 'flat' : 'outlined'"
            :prepend-icon="draft.voices.includes(p) ? 'mdi-check' : undefined"
            :class="{ 'voice-on': draft.voices.includes(p), locked: p === 'device' }"
            @click="toggleVoiceMode(p, !draft.voices.includes(p))"
          >{{ voiceName(p) }}</v-chip>
        </div>
        <div class="devicenote"><v-icon icon="mdi-cellphone" size="13" />{{ t('access.deviceAlways') }}</div>

        <div class="defaultvoice" data-testid="access-default-voice">
          <div class="parttitle"><v-icon icon="mdi-star-outline" size="14" />{{ t('access.defaultVoiceTitle') }}</div>
          <div class="defaultvoicechips">
            <v-chip
              size="small"
              :color="!defaultVoice ? 'primary' : undefined"
              :variant="!defaultVoice ? 'flat' : 'outlined'"
              :prepend-icon="!defaultVoice ? 'mdi-check' : undefined"
              :class="{ chosen: !defaultVoice }"
              data-testid="access-default-app"
              @click="setDefaultVoice(null)"
            >{{ t('access.defaultVoiceApp') }}</v-chip>
            <v-chip
              v-for="mode in defaultVoiceChoices"
              :key="mode"
              size="small"
              :color="defaultVoice === mode ? 'primary' : undefined"
              :variant="defaultVoice === mode ? 'flat' : 'outlined'"
              :prepend-icon="defaultVoice === mode ? 'mdi-check' : undefined"
              :class="{ chosen: defaultVoice === mode }"
              :data-testid="`access-default-${mode}`"
              @click="setDefaultVoice(mode)"
            >{{ voiceName(mode) }}</v-chip>
          </div>
          <div class="devicenote"><v-icon icon="mdi-information-outline" size="13" />{{ t('access.defaultVoiceNote') }}</div>
        </div>
      </div>

      <div class="efoot">
        <div v-if="error" class="errline" role="alert"><v-icon icon="mdi-alert-circle-outline" size="16" />{{ error }}</div>
        <div class="footrow">
          <span v-if="saved && !dirty" class="okline"><v-icon icon="mdi-check" size="14" />{{ t('access.saved') }}</span>
          <v-btn variant="flat" color="primary" class="act3d act3d-green" :loading="saving" :disabled="!dirty" data-testid="access-save" @click="save">
            {{ t('users.saveChanges') }}
          </v-btn>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.editor {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
}
.ehead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 11px 20px;
  border-radius: 24px 24px 0 0;
  background: linear-gradient(135deg, rgba(142, 78, 198, 0.18), rgba(142, 78, 198, 0.04));
  border-bottom: 1px solid rgba(142, 78, 198, 0.22);
}
.etitle {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1.12rem;
  font-weight: 800;
  color: var(--jp);
  line-height: 1.2;
}
.euser {
  font-weight: 700;
  color: #8e4ec6;
}
.ebody {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  width: 100%;
  padding: 12px 16px 14px;
}
/* Under the voice card, inside the scrolling body: the button follows the settings instead of being pinned at the bottom. */
.efoot {
  margin-top: 10px;
  padding: 10px 0 0;
  border-top: 1px solid var(--paper-edge);
}
.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 14px;
  background: rgba(var(--v-theme-primary), 0.09);
  border: 1px solid rgba(var(--v-theme-primary), 0.14);
  margin-bottom: 10px;
}
.section {
  margin-top: 10px;
  padding: 12px 14px;
  border-radius: 16px;
  background: rgba(var(--v-theme-surface), 0.72);
  border: 1px solid var(--paper-edge);
}
.section .parttitle {
  margin-top: 0;
}
.count {
  margin-left: 2px;
  padding: 0 5px;
  border-radius: 999px;
  font-size: 0.68rem;
  color: rgb(var(--v-theme-on-primary));
  background: rgb(var(--v-theme-primary));
}
.srow {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.slast {
  font-size: 0.78rem;
  color: var(--forest);
}
.editlink {
  text-transform: none;
}
.parttitle {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 10px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--forest);
}
.allrow {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
  flex-wrap: wrap;
}
.allchip {
  cursor: pointer;
}
.usdef {
  margin-left: auto;
  text-transform: none;
}
.state {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--forest);
  background: rgba(var(--v-theme-primary), 0.09);
}
.state.none {
  color: rgb(var(--v-theme-error));
  background: rgba(var(--v-theme-error), 0.1);
}
.deckchips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.deckchip {
  cursor: pointer;
}
.deckchip.chosen {
  box-shadow: 0 2px 0 rgba(var(--v-theme-primary), 0.35);
}
/* The global default decks use the info colour, so a default and a deck granted only to this person never look the same. */
.deckchip.defaultdeck.chosen {
  box-shadow: 0 2px 0 rgba(var(--v-theme-defaultdeck), 0.4);
}
.voicechips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin: 8px 0 0;
}
.voicechips .v-chip.locked {
  cursor: default;
}
.devicenote {
  display: flex;
  align-items: center;
  gap: 4px;
  margin-top: 5px;
  font-size: 0.75rem;
  color: var(--forest);
}
.defaultvoice {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 1px dashed var(--paper-edge);
}
.defaultvoice .parttitle {
  margin-top: 0;
}
.defaultvoicechips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.defaultvoicechips .v-chip {
  cursor: pointer;
}
.defaultvoicechips .v-chip.chosen {
  box-shadow: 0 2px 0 rgba(var(--v-theme-primary), 0.35);
}
.errline {
  display: flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 8px;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-error));
}
.footrow {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  width: 100%;
}
.okline {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--leaf);
}
.v-theme--dark .euser {
  color: #c9a6ee;
}
.v-theme--dark .slast,
.v-theme--dark .parttitle,
.v-theme--dark .state,
.v-theme--dark .devicenote {
  color: var(--leaf);
}
.v-theme--dark .state.none {
  color: #f0a39a;
}
.v-theme--dark .section {
  background: rgba(var(--v-theme-surface), 0.55);
}
</style>
