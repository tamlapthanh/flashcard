import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildIcons, ICON_CSS, ICON_FONT } from '../scripts/icons';

/* An icon missing from the cut-down font shows as an empty box, and nothing else would notice. */
it('the icon font holds every icon the app uses (if this fails: npm run icons)', async () => {
  const { css, font } = await buildIcons(); // also throws for a name that is not a Material Design icon
  expect(readFileSync(ICON_CSS, 'utf8').replace(/\r\n/g, '\n')).toBe(css);
  expect(readFileSync(ICON_FONT).equals(font), 'src/icons/mdi.woff2 is out of date: run npm run icons').toBe(true);
});
