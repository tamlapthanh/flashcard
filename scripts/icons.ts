import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import subsetFont from 'subset-font';

/*
 * `npm run icons`: writes src/icons/mdi.css and mdi.woff2, the Material Design Icons cut down to the icons the app uses.
 * The whole font is 7,000+ icons (400 kB, plus 350 kB of CSS). An icon is kept when its full name (mdi-...) is written in src/,
 * so never build a name out of pieces; the icons Vuetify uses by itself (arrows, checkboxes, ...) are always kept.
 * test/icons.test.ts fails when the two files are out of date.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const ICON_CSS = join(root, 'src/icons/mdi.css');
export const ICON_FONT = join(root, 'src/icons/mdi.woff2');

const NAME = /\bmdi-[a-z0-9]+(?:-[a-z0-9]+)*/g;
const namesIn = (file: string): string[] => readFileSync(file, 'utf8').match(NAME) ?? [];

export function usedIcons(): string[] {
  const src = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((f) => /\.(vue|ts)$/.test(f))
    .flatMap((f) => namesIn(join(root, 'src', f)));
  return [...new Set([...src, ...namesIn(join(root, 'node_modules/vuetify/lib/iconsets/mdi.js'))])].sort();
}

export async function buildIcons(): Promise<{ css: string; font: Buffer; count: number }> {
  const mdi = join(root, 'node_modules/@mdi/font');
  const codes = new Map<string, string>();
  for (const m of readFileSync(join(mdi, 'css/materialdesignicons.css'), 'utf8').matchAll(/\.(mdi-[a-z0-9-]+)::before \{\s*content: "\\([0-9A-F]+)"/g)) codes.set(m[1]!, m[2]!);

  const names = usedIcons();
  const unknown = names.filter((n) => !codes.has(n));
  if (unknown.length) throw new Error(`No such Material Design icon: ${unknown.join(', ')}`);

  const text = names.map((n) => String.fromCodePoint(parseInt(codes.get(n)!, 16))).join('');
  const font = await subsetFont(readFileSync(join(mdi, 'fonts/materialdesignicons-webfont.ttf')), text, { targetFormat: 'woff2' });
  const css = `/* Made by \`npm run icons\` (scripts/icons.ts) from @mdi/font: do not edit. Material Design Icons, pictogrammers.com, Apache 2.0. */
@font-face {
  font-family: "Material Design Icons";
  src: url("./mdi.woff2") format("woff2");
  font-weight: normal;
  font-style: normal;
}

.mdi:before,
.mdi-set {
  display: inline-block;
  font: normal normal normal 24px/1 "Material Design Icons";
  font-size: inherit;
  text-rendering: auto;
  line-height: inherit;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}

${names.map((n) => `.${n}::before { content: "\\${codes.get(n)}"; }`).join('\n')}
`;
  return { css, font, count: names.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { css, font, count } = await buildIcons();
  writeFileSync(ICON_CSS, css);
  writeFileSync(ICON_FONT, font);
  console.log(`${count} icons: mdi.woff2 ${(font.length / 1024).toFixed(1)} kB, mdi.css ${(css.length / 1024).toFixed(1)} kB`);
}
