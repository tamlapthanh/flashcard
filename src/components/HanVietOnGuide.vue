<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { cardTextVars } from '../cardText';
import { settings } from '../settings';
import { t } from '../i18n';
import type { HanVietOnGuide, HanVietOnGuidePair } from '../lib/hanvietOn';
import HanVietOnReference from './HanVietOnReference.vue';

/*
 * The "how it maps" guide for one row of the Hán Việt → On hint: the sound split into onset and final, the
 * On initials/endings the hint tables allow, and every On reading the dictionary has for the character.
 * It is client-only: no request, no reading invented, no change to the dictionary.
 */
const props = defineProps<{
  literal: string | null;
  guide: HanVietOnGuide | null;
}>();
const emit = defineEmits<{ close: [] }>();

const open = computed(() => props.literal !== null && props.guide !== null);
const textVars = computed(() => cardTextVars(settings.cardText));
const view = ref<'character' | 'rules'>('character');
const card = ref<{ $el?: HTMLElement } | null>(null);
const moreBtn = ref<HTMLButtonElement | null>(null);
const backBtn = ref<HTMLButtonElement | null>(null);

function scrollTop(): void {
  const el = card.value?.$el;
  if (el) el.scrollTop = 0;
}

function openRules(): void {
  view.value = 'rules';
  nextTick(() => {
    scrollTop();
    backBtn.value?.focus();
  });
}

function backToCharacter(): void {
  view.value = 'character';
  nextTick(() => {
    scrollTop();
    moreBtn.value?.focus();
  });
}

function close(): void {
  view.value = 'character';
  emit('close');
}

/* Another character opens on its own guide, never on the reference left from the previous one. */
watch(
  () => props.literal,
  () => {
    view.value = 'character';
  }
);
const onsText = computed(() => (props.guide?.pairs ?? []).map((p) => p.on).join(' · '));
const endingsText = computed(() =>
  (props.guide?.possibleEndings ?? []).map((e) => `-${e.roman ?? e.mora}`).join(' · ')
);
const partsText = (p: HanVietOnGuidePair): string =>
  `${p.kana} = ${p.initial || '∅'} + ${p.lastMora || '∅'}${p.lastRoman ? ` (-${p.lastRoman})` : ''}`;
</script>

<template>
  <v-bottom-sheet :model-value="open" @update:model-value="(v: boolean) => !v && close()">
    <!-- the sheet is full width but the card is narrower: a click on the empty sides (the wrapper itself) closes it -->
    <div class="side" @click.self="close">
      <v-card
        v-if="literal && guide"
        ref="card"
        class="pa-4 hvg"
        :class="{ wide: view === 'rules' }"
        rounded="t-xl"
        :style="textVars"
        role="dialog"
        aria-modal="true"
        :aria-label="view === 'rules' ? t('hvOn.rulesTitle') : t('hvOn.guideTitle', { char: literal })"
      >
        <div v-if="view === 'rules'" class="hvg-head">
          <button
            ref="backBtn"
            type="button"
            class="hvg-back"
            :aria-label="t('hvOn.rulesBack', { char: literal })"
            @click="backToCharacter"
          >
            <v-icon icon="mdi-arrow-left" size="18" />{{ t('hvOn.rulesBack', { char: literal }) }}
          </button>
          <div class="hvg-title">{{ t('hvOn.rulesTitle') }}</div>
          <v-btn class="hvg-close" icon="mdi-close" variant="text" size="small" :aria-label="t('related.close')" @click="close" />
        </div>
        <div v-else class="hvg-head">
          <v-icon icon="mdi-help-circle-outline" size="20" color="teal" />
          <div class="hvg-title">{{ t('hvOn.guideTitle', { char: literal }) }}</div>
        </div>

        <template v-if="view === 'character'">
          <div class="hvg-sound">
            <span class="jp hvg-lit" lang="ja">{{ literal }}</span>
            <span class="hvg-hv" lang="vi">{{ guide.display }}</span>
            <span class="hvg-arrow" aria-hidden="true">→</span>
            <span class="jp hvg-ons" lang="ja">{{ onsText }}</span>
          </div>

          <p class="hvg-intro">{{ t('hvOn.guideIntro', { sound: guide.display }) }}</p>

          <div class="hvg-break">
            <div class="hvg-part">
              <span class="label">{{ t('hvOn.guideStart') }}</span>
              <span v-if="!guide.onset" class="hvg-muted">{{ t('hvOn.guideStartNone') }}</span>
              <span v-else-if="!guide.onsetKnown" class="hvg-muted">{{ t('hvOn.guideNoTable') }}</span>
              <span v-else><b class="hv">{{ guide.onset }}</b> → {{ guide.possibleInitials.join(' · ') }}</span>
            </div>
            <div class="hvg-part">
              <span class="label">{{ t('hvOn.guideEnd') }}</span>
              <span v-if="!guide.displayFinal" class="hvg-muted">{{ t('hvOn.guideEndNone') }}</span>
              <span v-else-if="!guide.finalKnown" class="hvg-muted">{{ t('hvOn.guideNoTable') }}</span>
              <span v-else><b class="hv">-{{ guide.displayFinal }}</b> → {{ endingsText }}</span>
            </div>
          </div>

          <div class="hvg-onsblock">
            <div class="label">{{ t('hvOn.guideOns') }}</div>
            <div v-if="!guide.pairs.length" class="hvg-muted">{{ t('hvOn.guideNoOn') }}</div>
            <div v-for="(p, i) in guide.pairs" :key="p.on + '-' + i" class="hvg-onrow" :class="{ used: p.used }">
              <span class="jp hvg-on" lang="ja">{{ p.on }}</span>
              <span v-if="p.used" class="hvg-used">✓ {{ t('hvOn.used') }}</span>
              <span v-if="p.rule" class="hvg-rule">{{ p.rule }}</span>
              <span v-else class="hvg-norule">{{ t('hvOn.guideNoRule') }}</span>
              <span v-if="p.kana" class="hvg-parts">{{ partsText(p) }}</span>
            </div>
          </div>

          <p class="hvg-note">{{ t('hvOn.guideReal') }}</p>
          <p class="hvg-note">{{ t('hvOn.guideDisclaimer') }}</p>

          <button ref="moreBtn" type="button" class="hvg-more" @click.stop="openRules">
            <v-icon icon="mdi-book-open-page-variant-outline" size="18" />
            {{ t('hvOn.rulesOpen') }}
            <v-icon icon="mdi-chevron-right" size="18" />
          </button>
        </template>
        <HanVietOnReference v-else />

        <div class="hvg-actions">
          <v-btn
            v-if="view === 'rules'"
            variant="tonal"
            prepend-icon="mdi-arrow-left"
            class="hvg-action"
            @click="backToCharacter"
          >
            {{ t('hvOn.rulesBack', { char: literal }) }}
          </v-btn>
          <v-btn variant="tonal" prepend-icon="mdi-close" class="hvg-action" @click="close">{{ t('related.close') }}</v-btn>
        </div>
      </v-card>
    </div>
  </v-bottom-sheet>
</template>

<style scoped>
.side {
  display: flex;
  justify-content: center;
}
.hvg {
  width: min(520px, 96vw);
  max-height: 90dvh;
  overflow-y: auto;
  background: #fff; /* the same white as the kanji sheet; dark mode keeps the paper colour, below */
}
.hvg.wide {
  width: min(780px, 96vw);
}
.hvg-back {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 40px;
  padding: 4px 2px;
  border: 0;
  background: none;
  color: var(--leaf);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.hvg-back:hover,
.hvg-back:focus-visible {
  text-decoration: underline;
}
.hvg-close {
  margin-left: auto;
}
.hvg-more {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  min-height: 40px;
  margin-top: 12px;
  padding: 8px 10px;
  border: 1px solid var(--paper-edge);
  border-radius: 10px;
  background: var(--paper);
  color: var(--hv);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.hvg-more:hover,
.hvg-more:focus-visible {
  text-decoration: underline;
}
.hvg-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
}
.hvg-action {
  flex: 1;
}
.v-theme--dark .hvg {
  background: #1c3532; /* the same kanji panel as the sheet */
  border: 1px solid #2a4a44;
}
.v-theme--soft-mint .hvg {
  background: #eaf4e9;
  border: 1px solid #d1e3d4;
}
.v-theme--ocean-blue .hvg {
  background: #eaf2fa;
  border: 1px solid #d5e2f0;
}
.hvg-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 8px;
}
.hvg-title {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--forest);
}
.hvg-sound {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  margin-top: 12px;
}
.hvg-lit {
  font-size: var(--s-hvonLiteral, 16px);
  color: var(--c-hvonLiteral, var(--headword));
  font-weight: 600;
}
.hvg-hv {
  font-size: var(--s-hvonHanviet, 14px);
  font-weight: 700;
  letter-spacing: 0.04em;
  color: var(--c-hvonHanviet, var(--hv));
}
.hvg-arrow {
  opacity: 0.5;
}
.hvg-ons {
  font-size: var(--s-hvonOn, 14px);
  font-weight: 600;
  color: var(--c-hvonOn, var(--rd));
}
.hvg-intro {
  margin-top: 8px;
  font-size: 0.85rem;
  line-height: 1.45;
}
.hvg-break {
  display: grid;
  gap: 6px;
  margin-top: 10px;
}
.hvg-part {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  font-size: 0.85rem;
}
.hvg-muted {
  opacity: 0.7;
}
.hvg-onsblock {
  margin-top: 12px;
}
.hvg-onrow {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  margin-top: 6px;
  padding: 4px 6px;
  border-left: 2px solid transparent;
  border-radius: 4px;
}
.hvg-onrow.used {
  border-left-color: var(--hv);
  background: var(--paper);
}
.hvg-on {
  font-size: var(--s-hvonOn, 14px);
  font-weight: 600;
  color: var(--c-hvonOn, var(--rd));
}
.hvg-used {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--hv);
}
.hvg-rule {
  font-size: var(--s-hvonRule, 10.56px);
  color: var(--c-hvonRule, var(--leaf));
  opacity: 0.85;
}
.hvg-norule {
  font-size: 0.75rem;
  opacity: 0.75;
}
.hvg-parts {
  flex-basis: 100%;
  font-size: 0.75rem;
  opacity: 0.75;
}
.hvg-note {
  margin-top: 8px;
  font-size: 0.72rem;
  line-height: 1.4;
  color: var(--leaf);
  opacity: 0.8;
}
</style>
