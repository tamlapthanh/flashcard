<script setup lang="ts">
import { ref, watch } from 'vue';
import { api } from '../api';
import { t } from '../i18n';

/*
 * "Kanji with the 糸 radical": a folded section that reads the list when it is opened (the list is not part of any kanji record),
 * once per radical. Every character is a button; the owner decides what opening it shows (the kanji sheet or a kanji popup).
 */
const props = defineProps<{ radical: string }>();
const emit = defineEmits<{ open: [literal: string] }>();

const open = ref(false);
const list = ref<string[]>([]);
const loading = ref(false);
const failed = ref(false);

async function toggle(): Promise<void> {
  open.value = !open.value;
  if (!open.value || list.value.length > 0 || loading.value) return;
  const radical = props.radical;
  loading.value = true;
  failed.value = false;
  try {
    const literals = await api.kanjiSameRadical(radical);
    if (props.radical === radical) list.value = literals;
  } catch {
    if (props.radical === radical) failed.value = true;
  } finally {
    if (props.radical === radical) loading.value = false;
  }
}

/* Another radical replaces this section: forget the old list (a late answer must not land on the new one). */
watch(
  () => props.radical,
  () => {
    open.value = false;
    list.value = [];
    loading.value = false;
    failed.value = false;
  }
);
</script>

<template>
  <div class="same">
    <button type="button" class="label hint-toggle" :aria-expanded="open" @click.stop="toggle">
      <v-icon icon="mdi-view-grid-outline" size="14" />{{ t('kanji.sameRadicalBefore') }}<span class="jp srad">{{ radical }}</span>{{ t('kanji.sameRadicalAfter') }}<span v-if="list.length" class="samecount">({{ list.length }})</span><v-icon :icon="open ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
    </button>
    <div v-if="open" class="samewrap">
      <v-progress-linear v-if="loading" indeterminate color="primary" />
      <div v-else-if="failed" class="samenote">{{ t('kanji.sameRadicalFail') }}</div>
      <template v-else>
        <div v-if="list.length" class="sharegrid">
          <button v-for="l in list" :key="l" type="button" class="kshare jp" :aria-label="`Kanji ${l}`" @click.stop="emit('open', l)">{{ l }}</button>
        </div>
        <div v-else class="samenote">{{ t('kanji.sameRadicalNone') }}</div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.same {
  margin-top: 6px;
  padding: 6px 0;
}
/* the same folded-section title as Memory hint and Compounds (it takes its sizes from the Card Style variables of its owner) */
.hint-toggle {
  font-size: var(--s-kSection, 0.8rem);
  font-style: var(--i-kSection, normal);
  color: var(--c-kSection, var(--leaf));
  text-transform: none;
  display: flex;
  align-items: center;
  line-height: 1.2; /* a tight line box: the small title glyphs sit level with the icon, not a little below it */
  width: 100%;
  padding: 0;
  border: 0;
  background: none;
  font-family: inherit;
  cursor: pointer;
  text-align: start;
}
.samecount {
  margin-left: 4px;
  font-weight: 600;
}
/* the radical itself, in its own colour and bigger, so the title says which 部 the list is about */
.srad {
  margin: 0 3px;
  font-size: 1.1em;
  font-weight: 700;
  color: var(--c-kRadical, var(--jp));
}
.samewrap {
  margin-left: 18px;
}
.sharegrid {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  margin-top: 8px;
  max-height: 220px;
  overflow: auto;
}
.kshare {
  width: 40px;
  padding: 3px 0;
  text-align: center;
  font-size: var(--s-kPart, 20.8px);
  line-height: 1.2;
  color: var(--c-kPart, var(--jp));
  background: var(--paper);
  border: 1px solid var(--paper-edge);
  border-radius: 6px;
  cursor: pointer;
}
.kshare:hover {
  border-color: var(--leaf);
}
.samenote {
  margin-top: 8px;
  font-size: 0.75rem;
  color: var(--leaf);
}
</style>
