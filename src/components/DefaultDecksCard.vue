<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { api } from '../api';
import { t } from '../i18n';
import { sameChoice } from '../lib/access';
import { isCardFolded, setCardFolded } from '../lib/cardFold';

/*
 * The decks every normal user gets, edited on the Users screen. A person's own access panel starts with these ticked and can
 * take one away for that person only. The list is app-wide; the server checks it again on save.
 */
const props = defineProps<{ decks: { id: string; name: string }[]; defaults: string[] }>();
const emit = defineEmits<{ saved: [decks: string[]] }>();

const draft = ref<string[]>([...props.defaults]);
const saving = ref(false);
const saved = ref(false);
const error = ref('');
/** The header stays; the icon folds the deck chips away (remembered for this browser). */
const folded = ref(isCardFolded('default-decks'));
watch(folded, (value) => setCardFolded('default-decks', value));

watch(
  () => props.defaults,
  (next) => {
    draft.value = [...next];
    error.value = '';
  }
);

const dirty = computed(() => !sameChoice(draft.value, props.defaults));
const countText = computed(() => {
  const n = draft.value.length;
  if (n === 0) return t('users.defaultsEmpty');
  return n === 1 ? t('access.one') : t('access.count', { n });
});

function toggle(id: string): void {
  saved.value = false;
  error.value = '';
  draft.value = draft.value.includes(id) ? draft.value.filter((x) => x !== id) : [...draft.value, id];
}

async function save(): Promise<void> {
  if (saving.value || !dirty.value) return;
  saving.value = true;
  error.value = '';
  try {
    const result = await api.setDefaultDecks([...draft.value]);
    draft.value = [...result.defaultDecks];
    saved.value = true;
    emit('saved', result.defaultDecks);
  } catch {
    error.value = t('users.fail');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="paper-card defcard" :class="{ folded }" data-testid="users-defaults">
    <div class="defhead">
      <div class="deftext">
        <div class="deftitle">
          <v-icon icon="mdi-star-outline" size="16" />{{ t('users.defaultsTitle') }}
          <span class="defcount">{{ countText }}</span>
        </div>
      </div>
      <v-btn
        icon
        variant="text"
        size="small"
        :aria-expanded="!folded"
        :aria-label="t('tip.section')"
        :data-tip="t('tip.section')"
        data-testid="users-defaults-fold"
        @click="folded = !folded"
      >
        <v-icon :icon="folded ? 'mdi-chevron-down' : 'mdi-chevron-up'" size="20" />
      </v-btn>
    </div>
    <v-expand-transition>
      <div v-show="!folded" class="defbody">
        <div class="defsub">{{ t('users.defaultsDesc') }}</div>
        <div class="defrow">
        <div class="defchips">
          <v-chip
            v-for="d in decks"
            :key="d.id"
            size="small"
            class="jp"
            :class="{ chosen: draft.includes(d.id) }"
            :color="draft.includes(d.id) ? 'primary' : undefined"
            :variant="draft.includes(d.id) ? 'flat' : 'outlined'"
            :prepend-icon="draft.includes(d.id) ? 'mdi-check' : undefined"
            :data-testid="`default-deck-${d.id}`"
            @click="toggle(d.id)"
          >{{ d.name }}</v-chip>
        </div>
        <div class="defactions">
          <span v-if="error" class="errline" role="alert"><v-icon icon="mdi-alert-circle-outline" size="15" />{{ error }}</span>
          <span v-else-if="saved && !dirty" class="okline"><v-icon icon="mdi-check" size="14" />{{ t('access.saved') }}</span>
          <v-btn variant="flat" color="primary" class="act3d act3d-green" :loading="saving" :disabled="!dirty" data-testid="users-defaults-save" @click="save">
            {{ t('access.save') }}
          </v-btn>
        </div>
        </div>
      </div>
    </v-expand-transition>
  </div>
</template>

<style scoped>
.defcard {
  padding: 0;
  overflow: hidden;
  background: #fff;
}
.v-theme--dark .defcard {
  background: rgb(var(--v-theme-surface));
}
.defhead {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 8px 14px;
  background: rgba(var(--v-theme-defaultdeck), 0.12);
  border-bottom: 1px solid var(--paper-edge);
}
.defcard.folded .defhead {
  border-bottom: none;
}
.deftext {
  min-width: 0;
}
.defhead :deep(.v-btn) {
  flex-shrink: 0;
  margin-right: -6px;
}

.deftitle {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.95rem;
  font-weight: 800;
  color: var(--jp);
}
.defbody {
  padding: 10px 14px;
}
.defsub {
  margin-top: 0;
  font-size: 0.78rem;
  color: var(--forest);
}
.defcount {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 0.76rem;
  font-weight: 600;
  color: rgb(var(--v-theme-defaultdeck));
  background: rgba(var(--v-theme-defaultdeck), 0.14);
}
/* The chips and the Save button share one line (wrapping on a narrow screen). */
.defrow {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.defchips {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  flex: 1 1 260px;
  min-width: 0;
}
.defchips .v-chip {
  cursor: pointer;
}
.defchips .v-chip.chosen {
  box-shadow: 0 2px 0 rgba(var(--v-theme-primary), 0.35);
}
.defactions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 10px;
  flex: 0 0 auto;
  margin-left: auto;
}
.okline {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--leaf);
}
.errline {
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 0.82rem;
  color: rgb(var(--v-theme-error));
}
.v-theme--dark .defsub {
  color: var(--leaf);
}
</style>
