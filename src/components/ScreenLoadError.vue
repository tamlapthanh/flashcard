<script setup lang="ts">
import { t } from '../i18n';
import { retryScreen } from '../lib/chunkReload';
import TopBar from './TopBar.vue';
</script>

<!-- Shown in place of a screen whose file could not be loaded (lib/chunkReload.ts); the same look as the failed state of StudyLoadView. -->
<template>
  <TopBar />
  <div class="loadscreen" role="alert" data-testid="screen-load-error">
    <v-icon icon="mdi-alert-circle-outline" size="48" color="error" />
    <div class="text-body-1">{{ t('err.screen') }}</div>
    <v-btn color="primary" prepend-icon="mdi-refresh" :data-tip="t('tip.retry')" data-testid="screen-load-retry" @click="retryScreen">{{ t('deck.retry') }}</v-btn>
  </div>
</template>
