<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
import { api, fetchVoicePreview, me, serverInfo, type VoiceConfig, type VoiceMode, type VoiceOption, type VoiceOptions, type VoiceProvider } from '../api';
import { dateLocale, t } from '../i18n';
import { isCardFolded, setCardFolded } from '../lib/cardFold';
import { clearSpeechCaches } from '../lib/speech';
import { settings } from '../settings';

/*
 * The admin voice card on the Users screen, in the same shape as the default decks card: source, files, cache and the two
 * provider panels side by side. It is not fold-away: everything an admin needs is visible at once.
 */
type VoiceUsage = { used: number; limit: number; percent: number; resetAt: string | null; tier: string | null };
type GoogleUsage = { used: number; limit: number; percent: number; month: string; stored: boolean; error: string | null };

const usage = ref<VoiceUsage | null>(null);
const usageState = ref<'idle' | 'loading' | 'error'>('idle');
const googleUsage = ref<GoogleUsage | null>(null);
const googleState = ref<'idle' | 'loading' | 'error'>('idle');

/** The source chips: the phone's voice first, then the server providers this install has a key for. */
const providers = computed<VoiceMode[]>(() => ['device', ...me.voiceAvailable.filter((p) => p !== 'device')]);
const hasEleven = computed(() => providers.value.includes('elevenlabs'));
const hasGoogle = computed(() => providers.value.includes('google'));
const both = computed(() => hasEleven.value && hasGoogle.value);
const hasProviders = computed(() => hasEleven.value || hasGoogle.value);
/** The two switch rows sit side by side; when only one applies it takes the full width. */
const switchCount = computed(() => Number(serverInfo.saveVoice) + Number(me.voiceProvider !== 'device'));
/** The header stays; the icon folds the rest of the card away (remembered for this browser). */
const folded = ref(isCardFolded('default-voice'));
watch(folded, (value) => setCardFolded('default-voice', value));

const voiceName = (p: VoiceMode): string => (p === 'device' ? t('set.voiceDevice') : p === 'google' ? t('set.voiceGoogle') : t('set.voiceElevenlabs'));
const voiceChipColor = (p: VoiceMode): string | undefined => (p === 'elevenlabs' ? 'warning' : p === 'google' ? 'info' : undefined);
const switching = ref<VoiceMode | null>(null);
const voiceError = ref('');

const googleText = computed(() => (googleUsage.value ? { used: googleUsage.value.used.toLocaleString(dateLocale()), limit: googleUsage.value.limit.toLocaleString(dateLocale()) } : null));
const googleLimitReached = computed(() => !!googleUsage.value && googleUsage.value.limit > 0 && googleUsage.value.used >= googleUsage.value.limit);

async function switchVoice(provider: unknown): Promise<void> {
  if (typeof provider !== 'string' || switching.value || provider === me.voiceProvider) return;
  if (provider === 'google' && googleLimitReached.value && googleText.value) {
    voiceError.value = t('set.voiceGoogleLimitReached', googleText.value);
    return;
  }
  const picked = provider as VoiceMode;
  switching.value = picked;
  voiceError.value = '';
  try {
    const saved = await api.setVoiceProvider(picked);
    me.voiceProvider = saved.provider;
    me.voiceVersion = saved.updatedAt;
    await clearSpeechCaches();
  } catch {
    voiceError.value = picked === 'google' ? t('set.voiceGoogleCheckFail') : t('set.voiceSwitchFail');
  } finally {
    switching.value = null;
  }
}

const voiceOptions = ref<VoiceOptions | null>(null);
const voiceOptionsState = ref<'idle' | 'loading' | 'error'>('idle');
const voiceForm = ref<VoiceConfig | null>(null);
const voiceSaving = reactive({ elevenlabs: false, google: false });
const voiceSaved = reactive({ elevenlabs: false, google: false });
const previewing = reactive({ elevenlabs: false, google: false });
const voiceFormError = ref<'' | 'elevenlabs' | 'google'>('');
const voiceFormErrorText = ref('');
let previewAudio: HTMLAudioElement | null = null;
let previewUrl = '';

const cloneVoice = (config: VoiceConfig): VoiceConfig => ({ ...config, elevenlabs: { ...config.elevenlabs }, google: { ...config.google } });

async function loadVoiceOptions(): Promise<void> {
  voiceOptionsState.value = 'loading';
  voiceFormError.value = '';
  try {
    const options = await api.voiceOptions();
    voiceOptions.value = options;
    voiceForm.value = cloneVoice(options.current);
    voiceOptionsState.value = 'idle';
  } catch {
    voiceOptionsState.value = 'error';
  }
}

const elevenDirty = computed(() => {
  const current = voiceOptions.value?.current;
  const form = voiceForm.value;
  return !!current && !!form && (current.elevenlabs.voice !== form.elevenlabs.voice || current.elevenlabs.model !== form.elevenlabs.model || current.elevenlabs.speed !== form.elevenlabs.speed);
});
const googleDirty = computed(() => !!voiceOptions.value?.current && !!voiceForm.value && voiceOptions.value.current.google.voice !== voiceForm.value.google.voice);

async function saveVoice(provider: VoiceProvider): Promise<void> {
  const form = voiceForm.value;
  if (!form || voiceSaving[provider]) return;
  voiceSaving[provider] = true;
  voiceSaved[provider] = false;
  voiceFormError.value = '';
  const before = me.voiceVersion;
  try {
    const saved = await api.updateVoice(provider === 'elevenlabs' ? { elevenlabs: { ...form.elevenlabs } } : { google: { ...form.google } });
    me.voiceProvider = saved.provider;
    me.voiceVersion = saved.updatedAt;
    if (voiceOptions.value) voiceOptions.value.current = saved;
    const nextForm = cloneVoice(saved);
    if (provider === 'elevenlabs') nextForm.google = { ...form.google };
    else nextForm.elevenlabs = { ...form.elevenlabs };
    voiceForm.value = nextForm;
    if (saved.updatedAt !== before) await clearSpeechCaches();
    voiceSaved[provider] = true;
    setTimeout(() => (voiceSaved[provider] = false), 2000);
  } catch {
    voiceFormError.value = provider;
    voiceFormErrorText.value = t('set.voiceSettingsFail');
  } finally {
    voiceSaving[provider] = false;
  }
}

function stopPreview(): void {
  previewAudio?.pause();
  previewAudio = null;
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = '';
}

async function previewVoice(provider: VoiceProvider): Promise<void> {
  const form = voiceForm.value;
  if (!form || previewing[provider]) return;
  previewing[provider] = true;
  voiceFormError.value = '';
  try {
    const input = provider === 'elevenlabs'
      ? { provider, voice: form.elevenlabs.voice, model: form.elevenlabs.model, speed: form.elevenlabs.speed }
      : { provider, voice: form.google.voice };
    const blob = await fetchVoicePreview(input);
    stopPreview();
    previewUrl = URL.createObjectURL(blob);
    previewAudio = new Audio(previewUrl);
    previewAudio.onended = stopPreview;
    await previewAudio.play();
  } catch {
    voiceFormError.value = provider;
    voiceFormErrorText.value = t('set.voicePreviewFail');
  } finally {
    previewing[provider] = false;
    if (provider === 'google') void loadGoogleUsage();
  }
}

const voiceItemProps = (item: VoiceOption): { subtitle?: string } => {
  const parts: string[] = [];
  if (item.mine) parts.push(t('set.voiceMine'));
  if (item.detail === 'current') parts.push(t('set.voiceCurrent'));
  else if (item.detail) parts.push(item.detail);
  return { subtitle: parts.join(' · ') || undefined };
};

async function loadUsage(): Promise<void> {
  usageState.value = 'loading';
  try {
    usage.value = await api.speechUsage();
    usageState.value = 'idle';
  } catch {
    usageState.value = 'error';
  }
}
async function loadGoogleUsage(): Promise<void> {
  googleState.value = 'loading';
  try {
    googleUsage.value = await api.voiceUsage();
    googleState.value = 'idle';
  } catch {
    googleState.value = 'error';
  }
}

const usageReset = computed(() => (usage.value?.resetAt ? new Date(usage.value.resetAt).toLocaleDateString(dateLocale()) : ''));
const usageDays = computed(() => (usage.value?.resetAt ? Math.max(0, Math.ceil((new Date(usage.value.resetAt).getTime() - Date.now()) / 86_400_000)) : 0));
const googleReset = computed(() => {
  const parts = googleUsage.value?.month ? /^(\d{4})-(\d{2})$/.exec(googleUsage.value.month) : null;
  if (!parts) return null;
  const reset = new Date(Number(parts[1]), Number(parts[2]), 1);
  return { date: reset.toLocaleDateString(dateLocale()), days: Math.max(0, Math.ceil((reset.getTime() - Date.now()) / 86_400_000)) };
});
const usageColor = computed(() => colorFor(usage.value?.percent ?? 0));
function colorFor(percent: number): string {
  return percent > 50 ? 'error' : 'primary'; // more than half the month's allowance is already red
}

/* /api/voice may answer after this card mounts: load each provider's usage as soon as it turns out to be available. */
watch(hasEleven, (has) => {
  if (has && !usage.value && usageState.value !== 'loading') void loadUsage();
}, { immediate: true });
watch(hasGoogle, (has) => {
  if (has && !googleUsage.value && googleState.value !== 'loading') void loadGoogleUsage();
}, { immediate: true });

watch(hasProviders, (has) => {
  if (has && !voiceOptions.value && voiceOptionsState.value !== 'loading') void loadVoiceOptions();
}, { immediate: true });
onBeforeUnmount(stopPreview);
</script>

<template>
  <div class="paper-card dvoice" :class="{ folded }" data-testid="voice-section">
    <div class="dvhead">
      <div class="dvtitle"><v-icon icon="mdi-account-voice" size="17" />{{ t('set.voiceAdminTitle') }}</div>
      <v-btn
        icon
        variant="text"
        size="small"
        :aria-expanded="!folded"
        :aria-label="t('tip.section')"
        :data-tip="t('tip.section')"
        data-testid="voice-fold"
        @click="folded = !folded"
      >
        <v-icon :icon="folded ? 'mdi-chevron-down' : 'mdi-chevron-up'" size="20" />
      </v-btn>
    </div>

    <v-expand-transition>
      <div v-show="!folded" class="dvbody">
    <div class="dvpart">
      <div class="dvlabel">{{ t('set.voiceProvider') }}</div>
      <div class="sourcechips" data-testid="voice-provider">
        <v-chip
          v-for="p in providers"
          :key="p"
          :color="me.voiceProvider === p ? voiceChipColor(p) : undefined"
          :variant="me.voiceProvider === p ? 'flat' : 'tonal'"
          size="small"
          tag="button"
          type="button"
          :prepend-icon="me.voiceProvider === p ? 'mdi-check' : undefined"
          :disabled="!!switching || (p === 'google' && (googleLimitReached || googleState === 'loading'))"
          :aria-pressed="me.voiceProvider === p"
          :data-testid="'voice-provider-' + p"
          @click="switchVoice(p)"
        >{{ voiceName(p) }}</v-chip>
      </div>
      <v-alert v-if="googleLimitReached && googleText" type="warning" variant="tonal" density="compact" icon="mdi-alert-outline" class="mt-2" data-testid="google-limit">
        {{ t('set.voiceGoogleLimitReached', googleText) }}
      </v-alert>
      <div v-if="voiceError" class="hint">{{ voiceError }}</div>
      <div v-if="me.voiceProvider === 'device'" class="hint">{{ t('set.voiceDeviceNote') }}</div>
    </div>

    <div v-if="voiceForm && voiceOptions && hasProviders" class="dcolumns" :class="{ single: !both }">
      <div v-if="hasEleven" class="dcol providercol" data-testid="elevenlabs-settings">
        <div class="colhead eleven">ElevenLabs</div>
        <div class="colbody">
        <v-select v-model="voiceForm.elevenlabs.voice" :items="voiceOptions.elevenlabs.voices" :item-props="voiceItemProps" item-title="name" item-value="id" :label="t('set.voiceVoice')" density="compact" variant="outlined" hide-details class="mb-2" data-testid="voice-elevenlabs" />
        <v-select v-if="voiceOptions.elevenlabs.models.length" v-model="voiceForm.elevenlabs.model" :items="voiceOptions.elevenlabs.models" item-title="name" item-value="id" :label="t('set.voiceModel')" density="compact" variant="outlined" hide-details class="mb-2" data-testid="voice-model" />
        <div class="speedrow">
          <span>{{ t('set.voiceSpeed') }}</span>
          <v-slider v-model="voiceForm.elevenlabs.speed" :min="0.7" :max="1.2" :step="0.05" hide-details density="compact" color="primary" class="flex-grow-1 mx-2" />
          <span class="speedval">{{ voiceForm.elevenlabs.speed.toFixed(2) }}</span>
        </div>
        <div class="colactions">
          <v-btn size="small" color="primary" variant="flat" prepend-icon="mdi-content-save-outline" :disabled="!elevenDirty" :loading="voiceSaving.elevenlabs" @click="saveVoice('elevenlabs')">{{ voiceSaved.elevenlabs ? t('set.voiceSaved') : t('set.voiceSave') }}</v-btn>
          <v-btn size="small" variant="tonal" color="primary" prepend-icon="mdi-play" :loading="previewing.elevenlabs" @click="previewVoice('elevenlabs')">{{ t('set.voiceListen') }}</v-btn>
        </div>
        <div v-if="voiceFormError === 'elevenlabs'" class="hint">{{ voiceFormErrorText }}</div>
        <div class="usageblock">
          <div class="usagetitle">{{ t('set.voiceUsageElevenlabs') }}</div>
          <template v-if="usage">
            <v-progress-linear :model-value="usage.percent" :color="usageColor" height="7" rounded />
            <div class="usageline"><b>{{ usage.used.toLocaleString(dateLocale()) }}</b> / {{ usage.limit.toLocaleString(dateLocale()) }} credits</div>
            <div class="usagesub">
              {{ t('set.voiceLeft', { n: Math.max(0, usage.limit - usage.used).toLocaleString(dateLocale()) }) }}<template v-if="usageReset"> · {{ t('set.voiceUsageReset', { date: usageReset, days: usageDays }) }}</template>
            </div>
          </template>
          <div v-else-if="usageState === 'error'" class="hint">{{ t('set.voiceUsageError') }}</div>
          <div v-else class="hint">{{ t('set.voiceUsageLoading') }}</div>
        </div>
        </div>
      </div>

      <div v-if="hasGoogle" class="dcol providercol" data-testid="google-settings">
        <div class="colhead google">Google Cloud TTS</div>
        <div class="colbody">
        <v-select v-model="voiceForm.google.voice" :items="voiceOptions.google.voices" :item-props="voiceItemProps" item-title="name" item-value="id" :label="t('set.voiceVoice')" density="compact" variant="outlined" hide-details class="mb-2" data-testid="voice-google" />
        <div class="colactions">
          <v-btn size="small" color="primary" variant="flat" prepend-icon="mdi-content-save-outline" :disabled="!googleDirty" :loading="voiceSaving.google" @click="saveVoice('google')">{{ voiceSaved.google ? t('set.voiceSaved') : t('set.voiceSave') }}</v-btn>
          <v-btn size="small" variant="tonal" color="primary" prepend-icon="mdi-play" :loading="previewing.google" @click="previewVoice('google')">{{ t('set.voiceListen') }}</v-btn>
        </div>
        <div v-if="voiceFormError === 'google'" class="hint">{{ voiceFormErrorText }}</div>
        <div class="usageblock">
          <div class="usagetitle">{{ t('set.voiceUsageGoogle') }}</div>
          <template v-if="googleUsage">
            <v-progress-linear :model-value="googleUsage.percent" :color="colorFor(googleUsage.percent)" height="7" rounded />
            <div class="usageline"><b>{{ googleUsage.used.toLocaleString(dateLocale()) }}</b> / {{ t('set.voiceGoogleChars', { n: googleUsage.limit.toLocaleString(dateLocale()) }) }}</div>
            <div class="usagesub">
              {{ t('set.voiceGoogleLeft', { n: Math.max(0, googleUsage.limit - googleUsage.used).toLocaleString(dateLocale()) }) }} · {{ googleReset ? t('set.voiceUsageReset', googleReset) : t('set.voiceGoogleMonth', { month: googleUsage.month }) }}
            </div>
            <div v-if="!googleUsage.stored" class="usagesub">{{ t('set.voiceGoogleMemoryOnly') }}</div>
            <div v-else-if="googleUsage.error" class="usagesub">{{ t('set.voiceGoogleStoreError', { error: googleUsage.error }) }}</div>
          </template>
          <div v-else-if="googleState === 'error'" class="hint">{{ t('set.voiceGoogleUsageError') }}</div>
          <div v-else class="hint">{{ t('set.voiceGoogleUsageLoading') }}</div>
        </div>
        </div>
      </div>
    </div>
    <div v-else-if="hasProviders && voiceOptionsState === 'loading'" class="hint">{{ t('set.voiceOptionsLoading') }}</div>
    <div v-else-if="hasProviders && voiceOptionsState === 'error'" class="hint">
      {{ t('set.voiceOptionsError') }}
      <v-btn variant="tonal" size="small" class="ml-2" prepend-icon="mdi-refresh" @click="loadVoiceOptions">{{ t('deck.retry') }}</v-btn>
    </div>

    <div v-if="switchCount > 0" class="dswitchgrid" :class="{ single: switchCount < 2 }">
      <div v-if="serverInfo.saveVoice" class="dcol">
        <div class="switchrow">
          <div class="coltitle">{{ t('set.autoSaveVoice') }}</div>
          <v-switch v-model="settings.autoSaveVoice" color="primary" hide-details density="compact" :aria-label="t('set.autoSaveVoice')" data-testid="auto-save-voice" />
        </div>
        <div class="switchhint">{{ t('set.autoSaveVoiceSub') }}</div>
      </div>
      <div v-if="me.voiceProvider !== 'device'" class="dcol">
        <div class="switchrow">
          <div class="coltitle">{{ t('set.skipVoiceCache') }}</div>
          <v-switch v-model="settings.skipVoiceCache" color="primary" hide-details density="compact" :aria-label="t('set.skipVoiceCache')" data-testid="skip-voice-cache" />
        </div>
        <div class="switchhint">{{ t('set.skipVoiceCacheSub') }}</div>
      </div>
    </div>
      </div>
    </v-expand-transition>
  </div>
</template>

<style scoped>
.dvoice {
  padding: 0;
  overflow: hidden;
  background: #fff;
}
.v-theme--dark .dvoice {
  background: rgb(var(--v-theme-surface));
}
.dvhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  background: rgba(var(--v-theme-warning), 0.1);
  border-bottom: 1px solid var(--paper-edge);
}
.dvoice.folded .dvhead {
  border-bottom: none;
}
.dvhead :deep(.v-btn) {
  flex-shrink: 0;
  margin-right: -6px;
}
.dvbody {
  padding: 0 14px 8px;
}
.dvtitle {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--jp);
}
.dvpart {
  margin-top: 10px;
}
.dvlabel {
  margin-bottom: 4px;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--forest);
}
.sourcechips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 2px;
}
.sourcechips :deep(.v-chip) {
  cursor: pointer;
}
.sourcechips :deep(.v-chip--disabled) {
  cursor: default;
}
.dcolumns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 10px;
}
.dcolumns.single {
  grid-template-columns: minmax(0, 1fr);
}
.dcol {
  min-width: 0;
  padding: 10px;
  border: 1px solid var(--paper-edge);
  border-radius: 12px;
  background: #fff;
}
.v-theme--dark .dcol {
  background: rgb(var(--v-theme-surface));
}
.coltitle {
  margin-bottom: 8px;
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--jp);
}
.providercol {
  padding: 0;
  overflow: hidden;
}
.colhead {
  padding: 7px 10px;
  border-bottom: 1px solid var(--paper-edge);
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--jp);
}
.colhead.eleven {
  background: rgba(var(--v-theme-teal), 0.12); /* teal, so it is not the same orange as the card header */
}
.colhead.google {
  background: rgba(var(--v-theme-info), 0.1);
}
.colbody {
  padding: 10px;
}
.speedrow {
  display: flex;
  align-items: center;
  gap: 4px;
  font-size: 0.78rem;
}
.speedval {
  min-width: 34px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.colactions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.usageblock {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px dashed var(--paper-edge);
}
.usagetitle {
  margin-bottom: 4px;
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  color: var(--forest);
}
.usageline {
  margin-top: 4px;
  font-size: 0.78rem;
}
.usagesub {
  margin-top: 1px;
  font-size: 0.72rem;
  color: var(--forest);
}
.dswitchgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin-top: 10px;
}
.dswitchgrid.single {
  grid-template-columns: minmax(0, 1fr);
}
.switchrow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.switchrow .coltitle {
  margin-bottom: 0;
}
.switchrow :deep(.v-switch) {
  flex-shrink: 0;
}
.switchhint {
  margin-top: 1px;
  font-size: 0.74rem;
  color: var(--forest);
}
.hint {
  margin-top: 4px;
  font-size: 0.76rem;
  color: var(--forest);
}
.v-theme--dark .dvlabel,
.v-theme--dark .usagetitle,
.v-theme--dark .usagesub,
.v-theme--dark .switchhint,
.v-theme--dark .hint {
  color: var(--leaf);
}
@media (max-width: 760px) {
  .dcolumns {
    grid-template-columns: minmax(0, 1fr);
  }
  .dswitchgrid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
