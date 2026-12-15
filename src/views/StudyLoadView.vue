<script setup lang="ts">
import { computed, onUnmounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import TopBar from '../components/TopBar.vue';
import { t } from '../i18n';
import { api } from '../api';
import { loadDeckRun } from '../lib/startDeck';
import { activeSession, pendingStart, setActiveSession } from '../store';
import { settings } from '../settings';
import ListenView from './ListenView.vue';
import StudyView from './StudyView.vue';

/*
 * The /study route. Tapping a deck only says WHICH deck to study (store: pendingStart) and comes here at once; this screen shows a loading screen
 * while the cards come from the server, then hands over to the study screen. Without a pending deck (the menu, a reload, the arrow back from the
 * deck list) the study screen opens straight away, as before.
 */
const router = useRouter();
const job = pendingStart.value; // taken once: a retry reuses it
pendingStart.value = null;

// A saved run (no new deck asked for) is checked first: its decks may have been taken away since.
const ready = ref(!job && !activeSession.value);
const failed = ref(false);
const waking = ref(false);
let gone = false;
onUnmounted(() => (gone = true));

/* A run saved on this device may hold words of a deck the admin has taken away since (or, from an older version of the app,
   another user's run): it is dropped when one of its decks is no longer in the user's list. Offline, the run stays. */
async function checkSavedRun(): Promise<void> {
  const saved = activeSession.value;
  if (saved) {
    try {
      const allowed = new Set((await api.decks()).map((d) => d.id));
      if (saved.cards.some((c) => c.deckId && !allowed.has(c.deckId))) setActiveSession(null);
    } catch {
      /* offline or the server is asleep: keep the run */
    }
  }
  if (!gone) ready.value = true;
}

async function run(): Promise<void> {
  if (!job) {
    if (!ready.value) await checkSavedRun();
    return;
  }
  failed.value = false;
  waking.value = false;
  // A free server sleeps: if it does not answer quickly, say it is waking up instead of looking frozen.
  const wakeTimer = setTimeout(() => (waking.value = true), 2500);
  try {
    const outcome = await loadDeckRun(job);
    if (gone) return;
    // nothing due any more ("Review today" from a deck screen that was out of date): back to the decks, which now show the right count
    if (outcome === 'finished') await router.replace(job.review || job.hard ? { path: '/' } : { path: '/study', query: { finished: job.deckId } });
    if (!gone) ready.value = true;
  } catch {
    if (!gone) failed.value = true;
  } finally {
    clearTimeout(wakeTimer);
    waking.value = false;
  }
}
void run();
/* Studying by ear (settings.studyListen): the run goes to the listening screen while it lasts; with no run, or once it is finished,
   the study screen shows its usual empty / finished state. */
const listening = computed(() => {
  const run = activeSession.value;
  return settings.studyListen && !!run && !reactive(run).finished;
});
</script>

<template>
  <ListenView v-if="ready && listening" />
  <StudyView v-else-if="ready" />
  <template v-else>
    <TopBar :title="t('nav.study')" />
    <div class="loadscreen" role="status" aria-live="polite">
      <template v-if="!failed">
        <v-progress-circular indeterminate size="56" width="5" color="primary" />
        <div class="jp name">{{ job?.deckName ?? activeSession?.deckName }}</div>
        <div class="text-body-2 text-medium-emphasis">{{ waking ? t('deck.waking') : t('study.loading') }}</div>
      </template>
      <template v-else>
        <v-icon icon="mdi-alert-circle-outline" size="48" color="error" />
        <div class="text-body-1">{{ t('err.load') }}</div>
        <div class="d-flex ga-2">
          <v-btn color="primary" prepend-icon="mdi-refresh" :data-tip="t('tip.retry')" @click="run">{{ t('deck.retry') }}</v-btn>
          <v-btn variant="tonal" prepend-icon="mdi-cards-outline" @click="router.replace('/')">{{ t('study.backToDecks') }}</v-btn>
        </div>
      </template>
    </div>
  </template>
</template>

<style scoped>
/* a screen of its own: everything centred under the top bar */
.loadscreen {
  min-height: calc(100dvh - 48px);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  padding: 24px;
  text-align: center;
}
.name {
  font-size: 1.25rem;
  font-weight: 700;
  color: var(--headword);
}
</style>
