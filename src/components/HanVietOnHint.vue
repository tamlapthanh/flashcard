<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { t } from '../i18n';
import { loadKanji } from '../lib/kanjiLookup';
import { hanCharsOf, hanVietOnRows, type HanVietOnExample, type RubyLike } from '../lib/hanvietOn';
import type { KanjiInfo } from '../types';

/*
 * "Hán Việt → On": the pair the dictionary already has, with a short rule and an example. It never invents an On reading.
 * Study and KanjiBlock pass the kanji records they already hold; the word popup and the test feedback pass a headword and
 * the component loads the records (api.kanji is cached; lib/kanjiLookup shares the in-flight request).
 */
const props = defineProps<{
  kanji?: KanjiInfo | KanjiInfo[];
  chars?: string;
  headword?: string | null;
  reading?: string | null;
  ruby?: readonly RubyLike[] | null;
  examples?: readonly HanVietOnExample[];
  compact?: boolean;
  maxPairs?: number;
  maxExamples?: number;
}>();

const fetched = ref<KanjiInfo[]>([]);
const hintChars = computed(() => props.chars?.trim() || hanCharsOf(props.headword ?? ''));
const records = computed<KanjiInfo[]>(() => {
  if (props.kanji !== undefined) return Array.isArray(props.kanji) ? props.kanji : [props.kanji];
  return fetched.value;
});
const rows = computed(() =>
  hanVietOnRows(records.value, {
    ruby: props.ruby,
    reading: props.reading,
    examples: props.examples,
    maxPairs: props.maxPairs,
    maxExamples: props.compact ? 0 : props.maxExamples
  })
);

watch(
  [hintChars, () => props.kanji !== undefined],
  async ([chars, hasKanji]) => {
    if (hasKanji) return;
    if (!chars) {
      fetched.value = [];
      return;
    }
    try {
      const list = await loadKanji(chars);
      if (hintChars.value === chars) fetched.value = list;
    } catch {
      if (hintChars.value === chars) fetched.value = [];
    }
  },
  { immediate: true }
);
</script>

<template>
  <div v-if="rows.length" class="hvon" :class="{ compact }" :aria-label="t('hvOn.title')" aria-live="off">
    <div v-for="row in rows" :key="row.literal" class="hvon-row">
      <template v-if="!compact">
        <span class="hvon-lit jp" lang="ja">{{ row.literal }}</span>
        <span class="hvon-hv" lang="vi">{{ row.hanviet.toUpperCase() }}</span>
        <span class="hvon-arrow" aria-hidden="true">→</span>
      </template>
      <template v-else>
        <span class="hvon-hv" lang="vi">{{ row.hanviet.toUpperCase() }}</span>
        <span class="hvon-arrow" aria-hidden="true">→</span>
      </template>
      <span class="hvon-pairs">
        <span v-for="pair in row.pairs" :key="pair.on" class="hvon-pair" :class="{ 'hvon-used': pair.used }">
          <span class="hvon-on jp" lang="ja">{{ pair.on }}</span>
          <span v-if="pair.used" class="hvon-usedmark" :title="t('hvOn.used')" :aria-label="t('hvOn.used')">✓</span>
          <span v-if="pair.rule" class="hvon-rule">{{ pair.rule }}</span>
        </span>
      </span>
      <div v-if="!compact && row.examples.length" class="hvon-ex">
        <span class="hvon-exlabel">{{ t('hvOn.examples') }}</span>
        <span v-for="example in row.examples" :key="example.word" class="hvon-exword">
          <span class="jp">{{ example.word }}</span>
          <span v-if="example.reading" class="jp hvon-exrd">{{ example.reading }}</span>
          <span v-if="example.meaning" class="hvon-exme">{{ example.meaning }}</span>
        </span>
      </div>
    </div>
    <div v-if="!compact" class="hvon-rough">{{ t('hvOn.rough') }}</div>
  </div>
</template>

<style scoped>
.hvon {
  margin-top: 4px;
  font-size: var(--s-hvonHanviet, 14px);
  line-height: 1.35;
}
.hvon-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  margin-top: 4px;
}
.hvon-lit {
  font-size: var(--s-hvonLiteral, 16px);
  font-style: var(--i-hvonLiteral, normal);
  font-weight: 600;
  color: var(--c-hvonLiteral, var(--headword));
}
.hvon-hv {
  font-size: var(--s-hvonHanviet, 14px);
  font-style: var(--i-hvonHanviet, normal);
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--c-hvonHanviet, var(--hv));
}
.hvon-arrow {
  opacity: 0.5;
}
.hvon-pairs {
  display: flex;
  flex-wrap: wrap;
  gap: 2px 10px;
}
.hvon-pair {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
  padding: 1px 5px;
  border-left: 2px solid transparent;
  border-radius: 4px;
}
.hvon-pair.hvon-used {
  border-left-color: var(--hv);
  background: var(--paper);
}
.hvon-on {
  font-size: var(--s-hvonOn, 14px);
  font-style: var(--i-hvonOn, normal);
  font-weight: 600;
  color: var(--c-hvonOn, var(--c-kReading, var(--rd)));
}
.hvon-usedmark {
  font-size: 0.82em;
  font-weight: 700;
  color: var(--c-hvonOn, var(--hv));
}
.hvon-rule {
  font-size: var(--s-hvonRule, 10.56px);
  font-style: var(--i-hvonRule, normal);
  color: var(--c-hvonRule, var(--leaf));
  opacity: 0.75;
}
.hvon-ex {
  flex-basis: 100%;
  display: flex;
  flex-wrap: wrap;
  gap: 2px 8px;
  font-size: var(--s-hvonExample, 12px);
  font-style: var(--i-hvonExample, normal);
  color: var(--c-hvonExample, inherit);
}
.hvon-exlabel {
  font-size: var(--s-hvonRule, 10.56px);
  color: var(--c-hvonRule, var(--leaf));
  opacity: 0.7;
}
.hvon-exword {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 2px 6px;
}
.hvon-exrd {
  color: var(--c-hvonOn, var(--c-reading, var(--rd)));
}
.hvon-exme {
  opacity: 0.75;
}
.hvon-rough {
  margin-top: 3px;
  font-size: var(--s-hvonRule, 10.56px);
  font-style: var(--i-hvonRule, normal);
  color: var(--c-hvonRule, var(--leaf));
  opacity: 0.65;
}
.hvon.compact {
  font-size: var(--s-hvonHanviet, 14px);
  margin-top: 2px;
}
.hvon.compact .hvon-row {
  margin-top: 2px;
  gap: 2px 6px;
}
</style>
