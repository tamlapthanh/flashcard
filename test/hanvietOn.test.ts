import { describe, expect, it } from 'vitest';
import { explainHanVietOn, hanCharsOf, hanVietOnRows, rubyMatchesOn, splitHanViet, stripTones, toHiragana, usedOnsInWord } from '../src/lib/hanvietOn';
import type { KanjiInfo } from '../src/types';

const kanji = (over: Partial<KanjiInfo> & Pick<KanjiInfo, 'Literal'>): KanjiInfo => ({
  Onyomi: [],
  Kunyomi: [],
  Nanori: [],
  HanViet: null,
  MeaningsEn: [],
  MeaningsVi: [],
  Strokes: null,
  Jlpt: null,
  Grade: null,
  Radical: null,
  Components: [],
  ...over
});

describe('stripTones', () => {
  it('drops every tone and turns đ into d', () => {
    expect(stripTones('học')).toBe('hoc');
    expect(stripTones('quốc')).toBe('quoc');
    expect(stripTones('nhất')).toBe('nhat');
    expect(stripTones('thủy')).toBe('thuy');
    expect(stripTones('đại')).toBe('dai');
    expect(stripTones('ĐẠI')).toBe('dai');
  });
});

describe('splitHanViet', () => {
  it('splits the onset from the final, keeping the quality marks for the rule label', () => {
    expect(splitHanViet('học')).toEqual({ onset: 'h', final: 'oc', displayFinal: 'oc' });
    expect(splitHanViet('quốc')).toEqual({ onset: 'qu', final: 'oc', displayFinal: 'ôc' });
    expect(splitHanViet('nhất')).toEqual({ onset: 'nh', final: 'at', displayFinal: 'ât' });
    expect(splitHanViet('nguyệt')).toEqual({ onset: 'ng', final: 'uyet', displayFinal: 'uyêt' });
    expect(splitHanViet('giang')).toEqual({ onset: 'gi', final: 'ang', displayFinal: 'ang' });
    expect(splitHanViet('gìn')).toEqual({ onset: 'g', final: 'in', displayFinal: 'in' });
    expect(splitHanViet('thủy')).toEqual({ onset: 'th', final: 'uy', displayFinal: 'uy' });
    expect(splitHanViet('trà')).toEqual({ onset: 'tr', final: 'a', displayFinal: 'a' });
    expect(splitHanViet('quy')).toEqual({ onset: 'qu', final: 'y', displayFinal: 'y' });
    expect(splitHanViet('đại')).toEqual({ onset: 'đ', final: 'ai', displayFinal: 'ai' });
  });
});

describe('toHiragana', () => {
  it('keeps the prolonged sound mark', () => {
    expect(toHiragana('ガク')).toBe('がく');
    expect(toHiragana('ジュウ')).toBe('じゅう');
    expect(toHiragana('コー')).toBe('こー');
  });
});

describe('explainHanVietOn', () => {
  it('names the onset and final only when the real On matches them', () => {
    expect(explainHanVietOn('học', 'ガク')).toBe('h → g · -oc → -ku');
    expect(explainHanVietOn('quốc', 'コク')).toBe('qu → k · -ôc → -ku');
    expect(explainHanVietOn('nhật', 'ニチ')).toBe('nh → n · -ât → -chi');
    expect(explainHanVietOn('bạch', 'ハク')).toBe('b → h · -ach → -ku');
    expect(explainHanVietOn('bạch', 'ビャク')).toBe('b → by · -ach → -ku');
    expect(explainHanVietOn('nhân', 'ジン')).toBe('nh → j · -ân → -n');
    expect(explainHanVietOn('thập', 'ジュウ')).toBe('th → j · -âp → -u');
    expect(explainHanVietOn('nhất', 'イチ')).toBe('-ât → -chi');
  });

  it('also explains an initial-only or final-only pair, and gives up when neither matches', () => {
    expect(explainHanVietOn('kim', 'キン')).toBe('k → k · -im → -n');
    expect(explainHanVietOn('tam', 'サン')).toBe('t → s · -am → -n');
    expect(explainHanVietOn('lục', 'ロク')).toBe('l → r · -uc → -ku');
    expect(explainHanVietOn('vương', 'オウ')).toBe('-ương → -u');
    expect(explainHanVietOn('học', 'サン')).toBeNull();
  });
});

describe('rubyMatchesOn', () => {
  it('sees an exact reading, a sokuon and rendaku, but does not guess', () => {
    expect(rubyMatchesOn('がく', 'ガク')).toBe(true);
    expect(rubyMatchesOn('がっ', 'ガク')).toBe(true);
    expect(rubyMatchesOn('じゅっ', 'ジュウ')).toBe(true);
    expect(rubyMatchesOn('いっ', 'イチ')).toBe(true);
    expect(rubyMatchesOn('びき', 'ヒキ')).toBe(true);
    expect(rubyMatchesOn('ぴき', 'ヒキ')).toBe(true);
    expect(rubyMatchesOn('に', 'ニチ')).toBe(false);
    expect(rubyMatchesOn('がく', 'ガッ')).toBe(false);
    expect(rubyMatchesOn(null, 'ガク')).toBe(false);
  });
});

describe('usedOnsInWord', () => {
  it('reads the On used under the kanji in this word', () => {
    const ruby = [
      { text: '学', ruby: 'がっ' },
      { text: '校', ruby: 'こう' }
    ];
    expect([...usedOnsInWord('学', ['ガク'], ruby, 'がっこう')]).toEqual(['ガク']);
    expect([...usedOnsInWord('校', ['コウ'], ruby, 'がっこう')]).toEqual(['コウ']);
  });

  it('does not treat a single-kanji "On: … / Kun: …" list as a word reading', () => {
    expect(usedOnsInWord('学', ['ガク'], null, 'On: ガク、ガッ / Kun: まな').size).toBe(0);
  });

  it('skips a ruby cell that covers more than one kanji', () => {
    const ruby = [{ text: '学生', ruby: 'がくせい' }];
    expect(usedOnsInWord('学', ['ガク'], ruby, 'がくせい').size).toBe(0);
  });
});

describe('hanVietOnRows', () => {
  it('keeps only kanji with both readings, caps the pairs and adds an example', () => {
    const rows = hanVietOnRows(
      [
        kanji({ Literal: '学', HanViet: 'học', Onyomi: ['ガク'], Compounds: [{ Word: '学生', Reading: 'がくせい', Vi: 'học sinh' }] }),
        kanji({ Literal: '木', HanViet: null, Onyomi: ['モク'] }),
        kanji({ Literal: '水', HanViet: 'thủy', Onyomi: [] })
      ],
      { maxPairs: 4, maxExamples: 1 }
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.literal).toBe('学');
    expect(rows[0]!.pairs[0]).toEqual({ on: 'ガク', rule: 'h → g · -oc → -ku', used: false });
    expect(rows[0]!.examples[0]!.word).toBe('学生');
  });

  it('prefers the example pool and leaves out the word itself', () => {
    const rows = hanVietOnRows([kanji({ Literal: '学', HanViet: 'học', Onyomi: ['ガク'] })], {
      maxExamples: 1,
      examples: [
        { word: '学', reading: 'がく', meaning: 'học' },
        { word: '学校', reading: 'がっこう', meaning: 'trường học' }
      ]
    });
    expect(rows[0]!.examples.map((e) => e.word)).toEqual(['学校']);
  });
});

describe('hanCharsOf', () => {
  it('returns the unique Han characters in order', () => {
    expect(hanCharsOf('学生と学校')).toBe('学生校');
    expect(hanCharsOf('abc')).toBe('');
  });
});
