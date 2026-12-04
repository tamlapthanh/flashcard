import { describe, expect, it } from 'vitest';
import { explainHanVietOn, hanCharsOf, hanVietOnCoda, hanVietOnGuide, hanVietOnRows, hanVietOnRules, rubyMatchesOn, splitHanViet, stripTones, toHiragana, usedOnsInWord } from '../src/lib/hanvietOn';
import { COMMON_FINAL_KEYS, COMMON_ONSET_GROUPS, FINAL_EXAMPLES, MEMORABLE_PAIRS, ON_GROUPS, ONSET_EXAMPLES } from '../src/lib/hanvietOnExamples';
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

describe('hanVietOnGuide', () => {
  it('splits the Hán Việt sound and lists the On initials/endings the tables allow', () => {
    const guide = hanVietOnGuide('học', [{ on: 'ガク', used: true }])!;
    expect(guide.display).toBe('HỌC');
    expect(guide.onset).toBe('h');
    expect(guide.final).toBe('oc');
    expect(guide.displayFinal).toBe('oc');
    expect(guide.onsetKnown).toBe(true);
    expect(guide.finalKnown).toBe(true);
    expect(guide.possibleInitials).toEqual(['k', 'g', 'gy', 'w']);
    expect(guide.possibleEndings).toEqual([
      { mora: 'く', roman: 'ku' },
      { mora: 'き', roman: 'ki' },
      { mora: 'つ', roman: 'tsu' },
      { mora: 'ち', roman: 'chi' }
    ]);
    expect(guide.pairs[0]).toMatchObject({
      on: 'ガク',
      kana: 'がく',
      used: true,
      initial: 'g',
      initialMatched: true,
      lastMora: 'く',
      lastRoman: 'ku',
      finalMatched: true,
      rule: 'h → g · -oc → -ku'
    });
  });

  it('keeps the quality marks of the Hán Việt final', () => {
    const guide = hanVietOnGuide('quốc', [{ on: 'コク' }])!;
    expect(guide.onset).toBe('qu');
    expect(guide.final).toBe('oc');
    expect(guide.displayFinal).toBe('ôc');
    expect(guide.possibleInitials).toEqual(['k', 'g', 'ky', 'gy']);
    expect(guide.pairs[0]).toMatchObject({ initial: 'k', initialMatched: true, finalMatched: true, rule: 'qu → k · -ôc → -ku' });
  });

  it('explains a pair with no On initial or with no matching ending', () => {
    const nhat = hanVietOnGuide('nhất', [{ on: 'イチ' }])!;
    expect(nhat.pairs[0]).toMatchObject({
      initial: '',
      initialMatched: false,
      lastMora: 'ち',
      lastRoman: 'chi',
      finalMatched: true,
      rule: '-ât → -chi'
    });

    const vuong = hanVietOnGuide('vương', [{ on: 'オウ' }])!;
    expect(vuong.displayFinal).toBe('ương');
    expect(vuong.possibleInitials).toEqual(['b', 'm', 'w']);
    expect(vuong.pairs[0]).toMatchObject({ initial: '', initialMatched: false, lastMora: 'う', lastRoman: 'u', finalMatched: true, rule: '-ương → -u' });

    const none = hanVietOnGuide('học', [{ on: 'サン' }])!;
    expect(none.pairs[0]).toMatchObject({ initial: 's', initialMatched: false, lastMora: 'ん', lastRoman: 'n', finalMatched: false, rule: null });
  });

  it('does not throw when the onset or final is not in the tables', () => {
    const noOnset = hanVietOnGuide('pa', [{ on: 'ハ' }])!;
    expect(noOnset.onsetKnown).toBe(false);
    expect(noOnset.possibleInitials).toEqual([]);
    expect(noOnset.pairs[0]!.initialMatched).toBe(false);

    const noFinal = hanVietOnGuide('xen', [{ on: 'セン' }])!;
    expect(noFinal.finalKnown).toBe(false);
    expect(noFinal.possibleEndings).toEqual([]);
    expect(noFinal.pairs[0]!.rule).toBe('x → s'); // the onset still matches
  });

  it('handles empty input, empty pairs, uppercase input and a non-kana On', () => {
    expect(hanVietOnGuide('   ', [])).toBeNull();
    expect(hanVietOnGuide('học', [])!.pairs).toEqual([]);

    const upper = hanVietOnGuide('HỌC', [{ on: 'ガク' }])!;
    expect(upper.display).toBe('HỌC');
    expect(upper.pairs[0]).toMatchObject({ initialMatched: true, finalMatched: true, rule: 'h → g · -oc → -ku' });

    const odd = hanVietOnGuide('học', [{ on: '?' }])!;
    expect(odd.pairs[0]).toMatchObject({
      on: '?',
      kana: '',
      initial: '',
      initialMatched: false,
      lastMora: '',
      lastRoman: null,
      finalMatched: false,
      rule: null
    });
  });

  it('keeps every On reading in order, with its used mark', () => {
    const guide = hanVietOnGuide('thực', [
      { on: 'ショク', used: true },
      { on: 'ジキ' },
      { on: '?' }
    ])!;
    expect(guide.pairs.map((p) => p.on)).toEqual(['ショク', 'ジキ', '?']);
    expect(guide.pairs.map((p) => p.used)).toEqual([true, false, false]);
    expect(guide.pairs[0]!.rule).toBe(explainHanVietOn('thực', 'ショク'));
    expect(guide.pairs[1]!.rule).toBe(explainHanVietOn('thực', 'ジキ'));
  });
});

describe('hanVietOnRules and reference data', () => {
  it('exposes every usable rule, with q left out', () => {
    const rules = hanVietOnRules();
    expect(rules.onsets).toHaveLength(25);
    expect(rules.finals).toHaveLength(80);
    expect(rules.onsets.map((r) => r.onset)).not.toContain('q');
    expect(rules.onsets.find((r) => r.onset === 'h')!.initials).toEqual(['k', 'g', 'gy', 'w']);
    expect(rules.finals.find((r) => r.key === 'oc')!.endings.map((e) => e.roman)).toEqual(['ku', 'ki', 'tsu', 'chi']);
  });

  it('returns copies, so a caller cannot change the rules the hint uses', () => {
    const first = hanVietOnRules();
    (first.onsets[0]!.initials as string[]).push('zz');
    expect(hanVietOnRules().onsets[0]!.initials).not.toContain('zz');
  });

  it('groups every final by one coda family', () => {
    const rules = hanVietOnRules();
    const groups = rules.finals.map((r) => hanVietOnCoda(r.key));
    expect(groups.every((g) => ['c', 'p', 't', 'mn', 'ng', 'vowel'].includes(g))).toBe(true);
    expect(groups).toHaveLength(rules.finals.length);
    expect(hanVietOnCoda('ach')).toBe('c');
    expect(hanVietOnCoda('ap')).toBe('p');
    expect(hanVietOnCoda('at')).toBe('t');
    expect(hanVietOnCoda('an')).toBe('mn');
    expect(hanVietOnCoda('ang')).toBe('ng');
    expect(hanVietOnCoda('a')).toBe('vowel');
  });

  it('keeps every example inside a real rule and describes a real pair', () => {
    const rules = hanVietOnRules();
    const onsets = new Set(rules.onsets.map((r) => r.onset));
    const finals = new Set(rules.finals.map((r) => r.key));
    for (const key of Object.keys(ONSET_EXAMPLES)) expect(onsets.has(key)).toBe(true);
    for (const key of Object.keys(FINAL_EXAMPLES)) expect(finals.has(key)).toBe(true);
    for (const example of [...Object.values(ONSET_EXAMPLES), ...Object.values(FINAL_EXAMPLES)]) {
      expect(example.literal).not.toBe('');
      expect(example.hanviet).not.toBe('');
      expect(example.on).not.toBe('');
      expect(explainHanVietOn(example.hanviet, example.on)).not.toBeNull();
      if (example.word) {
        expect(example.word).toContain(example.literal);
        expect(example.reading).toBeTruthy();
      }
    }
    expect(ONSET_EXAMPLES['h']).toMatchObject({ literal: '会', on: 'カイ' });
    expect(FINAL_EXAMPLES['oc']).toMatchObject({ literal: '学', on: 'ガク' });
    expect(FINAL_EXAMPLES['ât']).toMatchObject({ literal: '日', on: 'ニチ' });
  });

  it('curates common lists that exist in the rule tables', () => {
    const rules = hanVietOnRules();
    const onsets = new Set(rules.onsets.map((r) => r.onset));
    const finals = new Set(rules.finals.map((r) => r.key));
    for (const group of COMMON_ONSET_GROUPS) for (const key of group.keys) expect(onsets.has(key)).toBe(true);
    for (const key of COMMON_FINAL_KEYS) expect(finals.has(key)).toBe(true);
    expect(MEMORABLE_PAIRS).toHaveLength(14);
    expect(ON_GROUPS).toHaveLength(2);
    expect(ON_GROUPS.find((g) => g.on === 'シン')!.chars.map((c) => c.literal)).toEqual(['心', '新', '身', '神', '進']);
    expect(ON_GROUPS.find((g) => g.on === 'カ')!.chars.map((c) => c.literal)).toEqual(['火', '化', '家', '可']);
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
