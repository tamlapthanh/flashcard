<script setup lang="ts">
/* The Sino-Viet rows of a word (back of the card, word popup): one row per kanji, in aligned columns: kanji | Sino-Vietnamese sound | meaning. */
defineProps<{ rows: { literal: string; hanviet: string | null; meaning: string }[] }>();
/* Only the kanji itself is tappable. */
const emit = defineEmits<{ open: [literal: string] }>();
</script>

<template>
  <div class="hvpairs">
    <div v-for="k in rows" :key="k.literal" class="hvp">
      <button type="button" class="jp k" :aria-label="`Kanji ${k.literal}`" @click.stop="emit('open', k.literal)">{{ k.literal }}</button><span class="hv">{{ k.hanviet ? k.hanviet.toUpperCase() : '' }}</span><span class="hm">{{ k.meaning }}</span>
    </div>
  </div>
</template>

<style scoped>
.hvpairs {
  /* one kanji per row, in three aligned columns: kanji | Sino-Viet sound | meaning */
  display: grid;
  grid-template-columns: auto auto minmax(0, 1fr);
  column-gap: 10px;
  row-gap: 6px;
  align-items: baseline;
}
.hvp {
  /* a plain row whose three parts sit in the columns of .hvpairs; only the kanji is a button (tap for the stroke order) */
  display: grid;
  grid-template-columns: subgrid;
  grid-column: 1 / -1;
  align-items: center;
  text-align: left;
}
/* Only the kanji is framed (and tappable), like the kanji tiles used to be: a thin border with rounded corners, no 3D edge. */
.hvp .k {
  font-family: var(--font-jp);
  cursor: pointer;
  color: var(--c-kanjiChar, var(--headword)); /* same red as the kanji in the word list */
  min-width: 42px;
  padding: 2px 8px;
  text-align: center;
  font-size: var(--s-kanjiChar);
  font-style: var(--i-kanjiChar);
  line-height: 1.2;
  background: rgb(var(--v-theme-surface));
  border: 1px solid var(--paper-edge);
  border-radius: 6px;
}
.hvp .k:hover {
  border-color: var(--leaf);
}
.hvp .hm {
  font-size: var(--s-kanjiMeaning);
  font-style: var(--i-kanjiMeaning);
  color: var(--c-kanjiMeaning, inherit);
  opacity: 0.85;
}
.hvp .hv {
  letter-spacing: 0.06em;
  font-size: var(--s-kanjiSound);
  font-style: var(--i-kanjiSound);
  color: var(--c-kanjiSound, var(--hv));
}
</style>
