<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { t } from '../i18n';
import { settings } from '../settings'; // the sheet is teleported out of the app: it carries the theme's class itself
import StatsPanel from './StatsPanel.vue';

/*
 * The study statistics of one user, for an admin (Users screen, and the "Everybody" table of the Statistics screen):
 * the same panel as the Statistics screen, in a sheet that comes up from the bottom. Same overlay, panel and header as
 * UserAccessSheet (a plain overlay, so the opening click does not close it); Escape or a tap outside closes it.
 */
const props = defineProps<{ modelValue: boolean; user: string | null }>();
const emit = defineEmits<{ 'update:modelValue': [boolean] }>();

const panel = ref<HTMLElement | null>(null);
let previousOverflow = '';

const close = (): void => emit('update:modelValue', false);
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && props.modelValue) close();
}
watch(
  () => props.modelValue,
  async (isOpen) => {
    if (isOpen) {
      await nextTick();
      panel.value?.focus();
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = previousOverflow;
    }
  }
);
onMounted(() => document.addEventListener('keydown', onKey));
onUnmounted(() => {
  document.removeEventListener('keydown', onKey);
  document.body.style.overflow = previousOverflow;
});
</script>

<template>
  <Teleport to="body">
    <Transition name="as">
      <div v-if="modelValue && user" class="as-overlay" :class="`v-theme--${settings.theme}`" data-testid="stats-sheet" @click.self="close">
        <div ref="panel" class="as-panel" role="dialog" aria-modal="true" :aria-label="t('stats.titleOf', { user })" tabindex="-1">
          <div class="ehead">
            <div class="etitle">{{ t('users.stats') }} (<span class="euser">{{ user }}</span>)</div>
            <v-btn icon="mdi-close" variant="text" size="small" :aria-label="t('users.cancel')" data-testid="stats-sheet-close" @click="close" />
          </div>
          <div class="ebody">
            <StatsPanel :user="user" />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
/* the overlay and panel of UserAccessSheet, and the header of UserAccessEditor */
.as-overlay {
  position: fixed;
  inset: 0;
  z-index: 2100;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  background: rgba(0, 0, 0, 0.42);
}
.as-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 86dvh;
  max-height: 900px;
  min-height: 0;
  background: var(--paper);
  color: var(--jp);
  outline: none;
  border-radius: 24px 24px 0 0;
  box-shadow: 0 -8px 32px rgba(0, 0, 0, 0.2);
}
.as-enter-active,
.as-leave-active {
  transition: opacity 0.22s ease;
}
.as-enter-from,
.as-leave-to {
  opacity: 0;
}
.as-enter-active .as-panel,
.as-leave-active .as-panel {
  transition: transform 0.24s ease;
}
.as-enter-from .as-panel,
.as-leave-to .as-panel {
  transform: translateY(100%);
}
@media (prefers-reduced-motion: reduce) {
  .as-enter-active,
  .as-leave-active,
  .as-enter-active .as-panel,
  .as-leave-active .as-panel {
    transition: none;
  }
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
  font-weight: 700;
  color: var(--jp);
  line-height: 1.2;
}
.euser {
  font-weight: 700;
  color: #8e4ec6;
}
.v-theme--dark .euser {
  color: #c9a6ee;
}
.ebody {
  flex: 1 1 auto;
  min-height: 0;
  overflow-y: auto;
  width: 100%;
  max-width: 980px; /* the access editor's width */
  margin-inline: auto;
  padding: 12px 16px 14px;
}
</style>
