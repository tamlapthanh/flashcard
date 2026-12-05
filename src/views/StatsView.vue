<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRoute } from 'vue-router';
import { me } from '../api';
import StatsOverview from '../components/StatsOverview.vue';
import StatsPanel from '../components/StatsPanel.vue';
import TopBar from '../components/TopBar.vue';
import { t } from '../i18n';

/*
 * The Statistics screen (menu > Statistics). Everybody sees their own numbers (StatsPanel). An admin has two tabs:
 * "Mine" and "Everybody" (StatsOverview: every user on one line; a line opens that user's statistics in a sheet).
 * /stats?user=<name> (admin) still opens another user's numbers directly.
 */
const route = useRoute();
const otherUser = typeof route.query.user === 'string' && route.query.user ? route.query.user : '';
const tab = ref<'mine' | 'all'>(route.query.tab === 'all' ? 'all' : 'mine');
const showTabs = computed(() => me.ready && me.admin && !otherUser);
const title = computed(() => (otherUser ? t('stats.titleOf', { user: otherUser }) : t('nav.stats')));
</script>

<template>
  <TopBar :title="title" back />

  <v-container fluid class="statspage">
    <div v-if="showTabs" class="tabs">
      <v-btn variant="flat" color="primary" prepend-icon="mdi-account-outline" class="act3d act3d-blue" :class="{ quiet: tab !== 'mine' }" data-testid="stats-tab-mine" @click="tab = 'mine'">{{ t('stats.tabMine') }}</v-btn>
      <v-btn variant="flat" color="primary" prepend-icon="mdi-account-multiple-outline" class="act3d act3d-blue" :class="{ quiet: tab !== 'all' }" data-testid="stats-tab-all" @click="tab = 'all'">{{ t('stats.tabAll') }}</v-btn>
    </div>
    <StatsOverview v-if="showTabs && tab === 'all'" />
    <StatsPanel v-else :user="otherUser || undefined" />
  </v-container>
</template>

<style scoped>
.statspage {
  width: 100%;
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-inline: 12px;
  padding-top: 4px;
  padding-bottom: 16px;
}
/* the view switch of the all-results screen */
.tabs {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
</style>
