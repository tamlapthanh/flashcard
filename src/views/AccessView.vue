<script setup lang="ts">
import AccessPanel from '../components/AccessPanel.vue';
import TopBar from '../components/TopBar.vue';
import { t } from '../i18n';

/* A page of its own for a direct link; the same panel is a section in Settings (admin only). */
</script>

<template>
  <TopBar :title="t('access.title')" back />
  <v-container fluid class="accesspage">
    <AccessPanel />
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
</style>
