<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api, me } from '../api';
import { dateLocale, t } from '../i18n';

/*
 * The two paid voices spend money in different ways (ElevenLabs credits, Google characters), so the admin sees both at a
 * glance at the top of the Users screen: one ring each, the month's use, and when it resets.
 */
type ElevenUsage = { used: number; limit: number; percent: number; resetAt: string | null; tier: string | null };
type GoogleUsage = { used: number; limit: number; percent: number; month: string; stored: boolean; error: string | null };

const eleven = ref<ElevenUsage | null>(null);
const elevenState = ref<'idle' | 'loading' | 'error'>('idle');
const google = ref<GoogleUsage | null>(null);
const googleState = ref<'idle' | 'loading' | 'error'>('idle');

const hasEleven = computed(() => me.voiceAvailable.includes('elevenlabs'));
const hasGoogle = computed(() => me.voiceAvailable.includes('google'));
const both = computed(() => hasEleven.value && hasGoogle.value);
const show = computed(() => hasEleven.value || hasGoogle.value);

async function loadEleven(): Promise<void> {
  elevenState.value = 'loading';
  try {
    eleven.value = await api.speechUsage();
    elevenState.value = 'idle';
  } catch {
    elevenState.value = 'error';
  }
}
async function loadGoogle(): Promise<void> {
  googleState.value = 'loading';
  try {
    google.value = await api.voiceUsage();
    googleState.value = 'idle';
  } catch {
    googleState.value = 'error';
  }
}

watch(hasEleven, (has) => {
  if (has && !eleven.value && elevenState.value !== 'loading') void loadEleven();
}, { immediate: true });
watch(hasGoogle, (has) => {
  if (has && !google.value && googleState.value !== 'loading') void loadGoogle();
}, { immediate: true });

function colorFor(percent: number): string {
  return percent > 50 ? 'error' : 'primary'; // more than half the month's allowance is already red
}

const elevenReset = computed(() => {
  if (!eleven.value?.resetAt) return null;
  const reset = new Date(eleven.value.resetAt);
  return { date: reset.toLocaleDateString(dateLocale()), days: Math.max(0, Math.ceil((reset.getTime() - Date.now()) / 86_400_000)) };
});
const googleReset = computed(() => {
  const parts = google.value?.month ? /^(\d{4})-(\d{2})$/.exec(google.value.month) : null;
  if (!parts) return null;
  const reset = new Date(Number(parts[1]), Number(parts[2]), 1);
  return { date: reset.toLocaleDateString(dateLocale()), days: Math.max(0, Math.ceil((reset.getTime() - Date.now()) / 86_400_000)) };
});
</script>

<template>
  <div v-if="show" class="paper-card usagewidget" data-testid="voice-usage-widget">
    <div class="uwhead"><v-icon icon="mdi-chart-donut" size="16" />{{ t('users.usageTitle') }}</div>
    <div class="uwgrid" :class="{ single: !both }">
      <div v-if="hasEleven" class="uwitem" data-testid="usage-elevenlabs">
        <v-progress-circular
          :model-value="eleven?.percent ?? 0"
          :color="colorFor(eleven?.percent ?? 0)"
          :size="64"
          :width="8"
          class="uwring"
        >
          <v-progress-circular v-if="elevenState === 'loading'" indeterminate :size="20" :width="3" color="primary" />
          <span v-else class="uwpct">{{ Math.round(eleven?.percent ?? 0) }}<small>%</small></span>
        </v-progress-circular>
        <div class="uwtext">
          <div class="uwname">ElevenLabs</div>
          <template v-if="eleven">
            <div class="uwline"><b>{{ eleven.used.toLocaleString(dateLocale()) }}</b> / {{ eleven.limit.toLocaleString(dateLocale()) }} credits</div>
            <div class="uwsub">
              {{ t('set.voiceLeft', { n: Math.max(0, eleven.limit - eleven.used).toLocaleString(dateLocale()) }) }}<template v-if="elevenReset"> · {{ t('set.voiceUsageReset', elevenReset) }}</template>
            </div>
          </template>
          <div v-else-if="elevenState === 'error'" class="uwsub err">{{ t('set.voiceUsageError') }}</div>
          <div v-else class="uwsub">{{ t('set.voiceUsageLoading') }}</div>
        </div>
      </div>

      <div v-if="hasGoogle" class="uwitem" data-testid="usage-google">
        <v-progress-circular
          :model-value="google?.percent ?? 0"
          :color="colorFor(google?.percent ?? 0)"
          :size="64"
          :width="8"
          class="uwring"
        >
          <v-progress-circular v-if="googleState === 'loading'" indeterminate :size="20" :width="3" color="primary" />
          <span v-else class="uwpct">{{ Math.round(google?.percent ?? 0) }}<small>%</small></span>
        </v-progress-circular>
        <div class="uwtext">
          <div class="uwname">Google Cloud TTS</div>
          <template v-if="google">
            <div class="uwline"><b>{{ google.used.toLocaleString(dateLocale()) }}</b> / {{ t('set.voiceGoogleChars', { n: google.limit.toLocaleString(dateLocale()) }) }}</div>
            <div class="uwsub">
              {{ t('set.voiceGoogleLeft', { n: Math.max(0, google.limit - google.used).toLocaleString(dateLocale()) }) }}<template v-if="googleReset"> · {{ t('set.voiceUsageReset', googleReset) }}</template>
            </div>
          </template>
          <div v-else-if="googleState === 'error'" class="uwsub err">{{ t('set.voiceGoogleUsageError') }}</div>
          <div v-else class="uwsub">{{ t('set.voiceGoogleUsageLoading') }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.usagewidget {
  padding: 0;
  overflow: hidden;
  background: #fff;
}
.v-theme--dark .usagewidget {
  background: rgb(var(--v-theme-surface));
}
.uwhead {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 8px 14px;
  background: rgba(var(--v-theme-info), 0.1);
  border-bottom: 1px solid var(--paper-edge);
  font-size: 0.95rem;
  font-weight: 700;
  color: var(--jp);
}
.uwgrid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 10px 14px;
}
.uwgrid.single {
  grid-template-columns: minmax(0, 1fr);
}
.uwitem {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}
.uwring {
  flex-shrink: 0;
}
.uwpct {
  font-size: 1.05rem;
  font-weight: 700;
}
.uwpct small {
  font-size: 0.68rem;
  font-weight: 700;
}
.uwtext {
  min-width: 0;
}
.uwname {
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--jp);
}
.uwline {
  margin-top: 2px;
  font-size: 0.78rem;
}
.uwsub {
  margin-top: 1px;
  font-size: 0.72rem;
  color: var(--forest);
}
.uwsub.err {
  color: rgb(var(--v-theme-error));
}
.v-theme--dark .uwsub {
  color: var(--leaf);
}
@media (max-width: 620px) {
  .uwgrid {
    grid-template-columns: minmax(0, 1fr);
  }
  .uwitem {
    gap: 10px;
  }
}
</style>
