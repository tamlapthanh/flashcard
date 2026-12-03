import { describe, expect, it } from 'vitest';
import { radicalGroups } from '../src/lib/radicals';

describe('radicals', () => {
  it('groups the kanji of a word by radical, in the word order, skipping the ones without a radical', () => {
    expect(
      radicalGroups([
        { Literal: '銀', Radical: '金' },
        { Literal: '行', Radical: '行' },
        { Literal: '々', Radical: null },
        { Literal: '銀', Radical: '金' } // the same character twice: one entry
      ])
    ).toEqual([
      { radical: '金', literals: ['銀'] },
      { radical: '行', literals: ['行'] }
    ]);
  });

  it('two kanji sharing a radical share one section', () => {
    expect(
      radicalGroups([
        { Literal: '林', Radical: '木' },
        { Literal: '森', Radical: '木' }
      ])
    ).toEqual([{ radical: '木', literals: ['林', '森'] }]);
  });

  it('none when no kanji has a radical', () => {
    expect(radicalGroups([])).toEqual([]);
    expect(radicalGroups([{ Literal: 'あ', Radical: null }])).toEqual([]);
    expect(radicalGroups([{ Literal: 'あ', Radical: '  ' }])).toEqual([]);
  });
});
