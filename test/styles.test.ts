import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/* Mistakes in the styles that neither the type check nor the other tests notice. */
const SRC = join(import.meta.dirname, '../src');
const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  .filter((f) => /\.(vue|css)$/.test(f))
  .map((f) => ({ name: f, text: readFileSync(join(SRC, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '') }));
const having = (wrong: (text: string) => boolean): string[] => files.filter((f) => wrong(f.text)).map((f) => f.name);

describe('styles', () => {
  it(':global() holds the whole selector (Vue drops what follows it: the rule then hits the whole theme)', () => {
    expect(having((s) => /:global\([^)]*\)[ \t]+[^\s{,]/.test(s))).toEqual([]);
  });

  it('what is teleported to <body> carries the class of the theme (its colours are defined on it)', () => {
    expect(having((s) => /<Teleport to="body">/.test(s) && !s.includes('v-theme--${settings.theme}'))).toEqual([]);
  });

  it('no font-weight 800: on Windows it picks Arial Black, which has no Vietnamese letters', () => {
    expect(having((s) => /font-weight:\s*800/.test(s))).toEqual([]);
  });
});
