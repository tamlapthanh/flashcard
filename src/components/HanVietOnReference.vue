<script setup lang="ts">
import { computed, ref } from 'vue';
import { t } from '../i18n';
import { explainHanVietOn, hanVietOnCoda, hanVietOnRules, type HanVietOnFinalRule, type HanVietOnRuleExample } from '../lib/hanvietOn';
import {
  COMMON_FINAL_KEYS,
  COMMON_ONSET_GROUPS,
  FINAL_EXAMPLES,
  MEMORABLE_PAIRS,
  ON_GROUPS,
  ONSET_EXAMPLES
} from '../lib/hanvietOnExamples';

/*
 * The "all rules" reference inside the Cách ghép âm sheet. Common patterns come first; the full rule tables
 * are folded. Examples are real dictionary characters (generated from vianiq-dict-ja.sqlite), never invented.
 */
const rules = hanVietOnRules();
const fullOnsetsOpen = ref(false);
const fullFinalsOpen = ref(false);

const CODA_GROUPS = [
  { id: 'c', labelKey: 'hvOn.rulesCodaC' },
  { id: 'p', labelKey: 'hvOn.rulesCodaP' },
  { id: 't', labelKey: 'hvOn.rulesCodaT' },
  { id: 'mn', labelKey: 'hvOn.rulesCodaMN' },
  { id: 'ng', labelKey: 'hvOn.rulesCodaNG' },
  { id: 'vowel', labelKey: 'hvOn.rulesCodaVowel' }
] as const;

function uniqueStrings(list: readonly string[]): string[] {
  return [...new Set(list)];
}

function uniqueExamples(list: readonly (HanVietOnRuleExample | undefined)[]): HanVietOnRuleExample[] {
  const seen = new Set<string>();
  return list.filter((ex): ex is HanVietOnRuleExample => {
    if (!ex) return false;
    const key = `${ex.literal}\u0000${ex.on}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const onsetRules = new Map(rules.onsets.map((rule) => [rule.onset, rule]));
const finalRules = new Map(rules.finals.map((rule) => [rule.key, rule]));

const commonOnsets = COMMON_ONSET_GROUPS.map((group) => ({
  label: group.label,
  initials: uniqueStrings(group.keys.flatMap((key) => onsetRules.get(key)?.initials ?? [])),
  examples: uniqueExamples(group.keys.map((key) => ONSET_EXAMPLES[key])).slice(0, 2)
})).filter((group) => group.initials.length > 0);

const commonFinals = COMMON_FINAL_KEYS.map((key) => finalRules.get(key))
  .filter((rule): rule is HanVietOnFinalRule => !!rule)
  .map((rule) => ({ rule, example: FINAL_EXAMPLES[rule.key] }));

const codaGroups = CODA_GROUPS.map((group) => {
  const finals = rules.finals.filter((rule) => hanVietOnCoda(rule.key) === group.id);
  return {
    ...group,
    finals,
    endings: uniqueStrings(finals.flatMap((rule) => rule.endings.map((ending) => `-${ending.roman ?? ending.mora}`))),
    examples: uniqueExamples(finals.map((rule) => FINAL_EXAMPLES[rule.key])).slice(0, 2)
  };
}).filter((group) => group.finals.length > 0);

const worked = (() => {
  const pair = MEMORABLE_PAIRS.find((item) => item.literal === '学') ?? MEMORABLE_PAIRS[0]!;
  return { ...pair, rule: explainHanVietOn(pair.hanviet, pair.on) };
})();

const endingsText = (rule: HanVietOnFinalRule): string =>
  rule.endings.map((ending) => `-${ending.roman ?? ending.mora}`).join(' · ');

const exampleText = (example: HanVietOnRuleExample | undefined): string =>
  example
    ? `${example.literal} ${example.hanviet.toUpperCase()} → ${example.on}${example.meaning ? ` · ${example.meaning}` : ''}`
    : '';
</script>

<template>
  <div class="hvr hvg-rules">
    <p class="hvr-intro">{{ t('hvOn.rulesIntro') }}</p>
    <p class="hvr-note">{{ t('hvOn.rulesToneNote') }}</p>

    <section class="hvr-box">
      <div class="label">{{ t('hvOn.rulesSteps') }}</div>
      <ol class="hvr-steps">
        <li>{{ t('hvOn.rulesStep1') }}</li>
        <li>{{ t('hvOn.rulesStep2') }}</li>
        <li>{{ t('hvOn.rulesStep3') }}</li>
      </ol>
      <div class="hvr-worked">
        <span class="label">{{ t('hvOn.rulesWorked') }}</span>
        <div class="hvr-workedline">
          <span class="jp" lang="ja">{{ worked.literal }}</span>
          <b class="hv" lang="vi">{{ worked.hanviet.toUpperCase() }}</b>
          <span aria-hidden="true">→</span>
          <span class="jp" lang="ja">{{ worked.on }}</span>
          <span v-if="worked.rule" class="hvr-rule">{{ worked.rule }}</span>
        </div>
      </div>
    </section>

    <section class="hvr-section">
      <div class="label">{{ t('hvOn.rulesCommonOnsets') }}</div>
      <div class="hvr-grid">
        <div v-for="group in commonOnsets" :key="group.label" class="hvr-row">
          <span class="hvr-key" lang="vi">{{ group.label }}</span>
          <span aria-hidden="true">→</span>
          <span class="hvr-ons">{{ group.initials.join(' · ') }}</span>
          <span v-for="example in group.examples" :key="example.literal + example.on" class="hvr-ex">
            {{ exampleText(example) }}
          </span>
        </div>
      </div>
    </section>

    <section class="hvr-section">
      <div class="label">{{ t('hvOn.rulesCommonFinals') }}</div>
      <div class="hvr-grid">
        <div v-for="item in commonFinals" :key="item.rule.key" class="hvr-row">
          <span class="hvr-key">{{ item.rule.display }}</span>
          <span aria-hidden="true">→</span>
          <span class="hvr-ons">{{ endingsText(item.rule) }}</span>
          <span v-if="item.example" class="hvr-ex">{{ exampleText(item.example) }}</span>
          <span v-else class="hvr-none">{{ t('hvOn.rulesNoExample') }}</span>
        </div>
      </div>
    </section>

    <section class="hvr-section">
      <div class="label">{{ t('hvOn.rulesCoda') }}</div>
      <p class="hvr-hint">{{ t('hvOn.rulesCodaHint') }}</p>
      <div class="hvr-grid">
        <div v-for="group in codaGroups" :key="group.id" class="hvr-row">
          <span class="hvr-key">{{ t(group.labelKey) }}</span>
          <span aria-hidden="true">→</span>
          <span class="hvr-ons">{{ group.endings.join(' · ') }}</span>
          <span v-for="example in group.examples" :key="example.literal + example.on" class="hvr-ex">
            {{ exampleText(example) }}
          </span>
        </div>
      </div>
    </section>

    <section class="hvr-section">
      <div class="label">{{ t('hvOn.rulesMemorable') }}</div>
      <div class="hvr-pairs">
        <div v-for="pair in MEMORABLE_PAIRS" :key="pair.literal" class="hvr-pair">
          <span class="jp" lang="ja">{{ pair.literal }}</span>
          <span class="hv" lang="vi">{{ pair.hanviet.toUpperCase() }}</span>
          <span aria-hidden="true">→</span>
          <span class="jp" lang="ja">{{ pair.on }}</span>
        </div>
      </div>
    </section>

    <section class="hvr-section">
      <div class="label">{{ t('hvOn.rulesOnGroups') }}</div>
      <p class="hvr-hint">{{ t('hvOn.rulesOnGroupsHint') }}</p>
      <div class="hvr-ongroups">
        <div v-for="group in ON_GROUPS" :key="group.on" class="hvr-ongroup">
          <div class="hvr-ongroup-head"><span class="jp" lang="ja">{{ group.on }}</span></div>
          <div class="hvr-ongroup-list">
            <span v-for="char in group.chars" :key="char.literal" class="hvr-pair">
              <span class="jp" lang="ja">{{ char.literal }}</span>
              <span class="hv" lang="vi">{{ char.hanviet.toUpperCase() }}</span>
            </span>
          </div>
        </div>
      </div>
    </section>

    <section class="hvr-section hvr-full">
      <div class="label">{{ t('hvOn.rulesFull') }}</div>
      <p class="hvr-hint">{{ t('hvOn.rulesFullHint') }}</p>

      <button type="button" class="hvr-toggle" :aria-expanded="fullOnsetsOpen" @click="fullOnsetsOpen = !fullOnsetsOpen">
        {{ t('hvOn.rulesFullOnsets', { n: rules.onsets.length }) }}
        <v-icon :icon="fullOnsetsOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
      </button>
      <div v-if="fullOnsetsOpen" class="hvr-rows">
        <div v-for="rule in rules.onsets" :key="rule.onset" class="hvr-row">
          <span class="hvr-key" lang="vi">{{ rule.onset }}</span>
          <span aria-hidden="true">→</span>
          <span class="hvr-ons">{{ rule.initials.join(' · ') }}</span>
          <span v-if="ONSET_EXAMPLES[rule.onset]" class="hvr-ex">{{ exampleText(ONSET_EXAMPLES[rule.onset]) }}</span>
          <span v-else class="hvr-none">{{ t('hvOn.rulesNoExample') }}</span>
        </div>
        <p class="hvr-hint">{{ t('hvOn.rulesQNote') }}</p>
      </div>

      <button type="button" class="hvr-toggle" :aria-expanded="fullFinalsOpen" @click="fullFinalsOpen = !fullFinalsOpen">
        {{ t('hvOn.rulesFullFinals', { n: rules.finals.length }) }}
        <v-icon :icon="fullFinalsOpen ? 'mdi-chevron-up' : 'mdi-chevron-down'" size="16" />
      </button>
      <div v-if="fullFinalsOpen" class="hvr-rows">
        <div v-for="group in codaGroups" :key="group.id" class="hvr-finalgroup">
          <div class="hvr-subhead">{{ t(group.labelKey) }}</div>
          <div v-for="rule in group.finals" :key="rule.key" class="hvr-row">
            <span class="hvr-key">{{ rule.display }}</span>
            <span aria-hidden="true">→</span>
            <span class="hvr-ons">{{ endingsText(rule) }}</span>
            <span v-if="FINAL_EXAMPLES[rule.key]" class="hvr-ex">{{ exampleText(FINAL_EXAMPLES[rule.key]) }}</span>
            <span v-else class="hvr-none">{{ t('hvOn.rulesNoExample') }}</span>
          </div>
        </div>
      </div>
    </section>

    <p class="hvr-note">{{ t('hvOn.rulesSource') }}</p>
    <p class="hvr-note">{{ t('hvOn.guideDisclaimer') }}</p>
  </div>
</template>

<style scoped>
.hvr {
  font-size: 0.9rem;
  line-height: 1.4;
}
.hvr-intro {
  margin-top: 8px;
}
.hvr-note,
.hvr-hint {
  margin-top: 6px;
  font-size: 0.78rem;
  line-height: 1.4;
  color: var(--leaf);
  opacity: 0.8;
}
.hvr-box {
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid var(--paper-edge);
  border-radius: 12px;
  background: var(--paper);
}
.hvr-steps {
  margin: 6px 0 0 18px;
  padding: 0;
}
.hvr-steps li {
  margin-top: 3px;
}
.hvr-worked {
  margin-top: 10px;
}
.hvr-workedline {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 4px 8px;
  margin-top: 4px;
}
.hvr-rule {
  font-size: var(--s-hvonRule, 0.78rem);
  color: var(--c-hvonRule, var(--leaf));
}
.hvr-section {
  margin-top: 16px;
}
.hvr-grid {
  display: grid;
  gap: 0;
  margin-top: 4px;
}
.hvr-row {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 2px 8px;
  padding: 6px 2px;
  border-bottom: 1px solid var(--paper-edge);
}
.hvr-key {
  font-weight: 700;
  color: var(--forest);
}
.hvr-ons {
  color: var(--c-hvonOn, var(--rd));
  font-weight: 600;
}
.hvr-ex {
  color: var(--c-hvonExample, inherit);
  opacity: 0.85;
}
.hvr-none {
  opacity: 0.6;
  font-size: 0.78rem;
}
.hvr-pairs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 6px;
  margin-top: 6px;
}
.hvr-pair {
  display: inline-flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px;
  padding: 5px 8px;
  border: 1px solid var(--paper-edge);
  border-radius: 8px;
  background: var(--paper);
}
.hvr-ongroups {
  display: grid;
  gap: 8px;
  margin-top: 6px;
}
.hvr-ongroup {
  padding: 8px 10px;
  border: 1px solid var(--paper-edge);
  border-radius: 10px;
  background: var(--paper);
}
.hvr-ongroup-head {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--c-hvonOn, var(--rd));
}
.hvr-ongroup-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}
.hvr-toggle {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
  margin-top: 8px;
  padding: 8px 2px;
  border: 0;
  border-bottom: 1px solid var(--paper-edge);
  background: none;
  font: inherit;
  font-weight: 700;
  color: var(--leaf);
  text-align: left;
  cursor: pointer;
}
.hvr-toggle:hover,
.hvr-toggle:focus-visible {
  text-decoration: underline;
}
.hvr-rows {
  margin-top: 4px;
}
.hvr-subhead {
  margin-top: 10px;
  padding-top: 6px;
  border-top: 1px solid var(--paper-edge);
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--leaf);
}
@media (min-width: 720px) {
  .hvr-grid {
    grid-template-columns: 1fr 1fr;
    column-gap: 18px;
  }
  .hvr-row {
    border-bottom: 1px solid var(--paper-edge);
  }
}
</style>
