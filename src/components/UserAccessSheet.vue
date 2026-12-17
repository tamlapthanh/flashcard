<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, watch } from 'vue';
import { api } from '../api';
import { t } from '../i18n';
import { settings } from '../settings'; // the sheet is teleported out of the app: it carries the theme's class itself
import type { ManagedUser, UserAccessInfo } from '../types';
import ConfirmDialog from './ConfirmDialog.vue';
import UserAccessEditor from './UserAccessEditor.vue';

/*
 * User access on the users screen: one wide panel that comes up from the bottom on every screen (a plain overlay, not a
 * navigation drawer, keeps the opening click from closing it). The editor is centred and capped at 980px.
 * Closing with unsaved changes asks first.
 */
const props = defineProps<{ modelValue: boolean; user: ManagedUser | null }>();
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [] }>();

const data = ref<UserAccessInfo | null>(null);
const loading = ref(false);
const failed = ref(false);
const editor = ref<InstanceType<typeof UserAccessEditor> | null>(null);
const panel = ref<HTMLElement | null>(null);
const discard = ref(false);
const panelOpen = ref(false);
let previousOverflow = '';

async function load(): Promise<void> {
  if (!props.user) return;
  loading.value = true;
  failed.value = false;
  try {
    data.value = await api.access();
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}

watch(
  () => [props.modelValue, props.user?.user] as const,
  ([isOpen]) => {
    panelOpen.value = isOpen;
    if (isOpen && props.user) void load();
    if (!isOpen) {
      discard.value = false;
      data.value = null;
      failed.value = false;
    }
  },
  { immediate: true }
);

/* Focus the panel when it opens, and close on Escape (with the same unsaved-changes guard). */
function onKey(event: KeyboardEvent): void {
  if (event.key === 'Escape' && panelOpen.value) requestClose();
}
watch(panelOpen, async (isOpen) => {
  if (isOpen) {
    await nextTick();
    panel.value?.focus();
    previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  } else {
    document.body.style.overflow = previousOverflow;
  }
});
onMounted(() => document.addEventListener('keydown', onKey));
onUnmounted(() => {
  document.removeEventListener('keydown', onKey);
  document.body.style.overflow = previousOverflow;
});

function requestClose(): void {
  if (editor.value?.isDirty()) {
    discard.value = true;
    return;
  }
  emit('update:modelValue', false);
}

function confirmDiscard(): void {
  discard.value = false;
  emit('update:modelValue', false);
}

function stayEditing(): void {
  discard.value = false;
}

function onSaved(): void {
  emit('saved');
}
</script>

<template>
  <Teleport to="body">
    <Transition name="as">
      <div v-if="panelOpen" class="as-overlay" :class="`v-theme--${settings.theme}`" data-testid="access-sheet" @click.self="requestClose">
        <div ref="panel" class="as-panel accessdrawer" role="dialog" aria-modal="true" :aria-label="t('access.title')" tabindex="-1">
          <div v-if="loading" class="state"><v-progress-linear indeterminate color="primary" /><span>{{ t('access.loading') }}</span></div>
          <div v-else-if="failed" class="state">
            <v-alert type="error" variant="tonal" density="compact">{{ t('access.loadFail') }}</v-alert>
            <div class="staterow">
              <v-btn variant="tonal" size="small" @click="load">{{ t('deck.retry') }}</v-btn>
              <v-btn variant="text" size="small" @click="emit('update:modelValue', false)">{{ t('users.cancel') }}</v-btn>
            </div>
          </div>
          <UserAccessEditor v-else-if="data && user" ref="editor" :user="user" :data="data" @close="requestClose" @saved="onSaved" />
        </div>
      </div>
    </Transition>
  </Teleport>

  <ConfirmDialog
    :model-value="discard"
    :title="t('access.discardTitle')"
    :message="t('access.discardAsk')"
    :confirm-label="t('access.discard')"
    :cancel-label="t('access.stay')"
    :danger="true"
    icon="mdi-alert-outline"
    confirm-icon="mdi-close"
    cancel-icon="mdi-arrow-left"
    @confirm="confirmDiscard"
    @cancel="stayEditing"
  />
</template>

<style scoped>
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
.state {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 18px;
}
.staterow {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
</style>
