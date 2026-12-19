import { describe, expect, it } from 'vitest';
import { listTexts } from '../src/lib/listSpeech';
import { applyRemoteSettings, normalizeSettings, settings, syncPayload } from '../src/settings';
import type { LightCard } from '../src/types';

const card = (over: Partial<LightCard>): LightCard => ({ lang: 'ja', headword: '旅行', reading: 'りょこう', hanviet: 'LỮ HÀNH', meaning: 'du lịch', ...over }) as LightCard;

describe('what auto play reads in the word list', () => {
  it('the Sino-Vietnamese reading (not in capitals), then the meaning', () => {
    expect(listTexts(card({}))).toEqual(['lữ hành', 'du lịch']);
    expect(listTexts(card({ headword: '一', hanviet: 'NHẤT', meaning: 'một' }))).toEqual(['nhất', 'một']);
    expect(listTexts(card({ hanviet: 'LẠC / NHẠC' }))[0]).toBe('lạc, nhạc');
  });

  it('only the meaning when there is no reading, and the same text only once', () => {
    expect(listTexts(card({ headword: 'サーバー', hanviet: null, meaning: 'máy chủ' }))).toEqual(['máy chủ']);
    expect(listTexts(card({ hanviet: 'CHÚ Ý', meaning: 'Chú ý' }))).toEqual(['chú ý']);
  });

  it('the meaning without Japanese notes and signs', () => {
    const meaning = (text: string) => listTexts(card({ hanviet: null, meaning: text }))[0];
    expect(meaning('Thứ ~, số ~')).toBe('Thứ, số');
    expect(meaning('của bên tôi/chúng tôi')).toBe('của bên tôi, chúng tôi');
    expect(meaning('Cho, tặng (kính ngữ của くれる)')).toBe('Cho, tặng');
    expect(meaning('Đi thăm hỏi (người bệnh)')).toBe('Đi thăm hỏi (người bệnh)');
  });
});

describe('the sound of the word list auto play', () => {
  it('is off until it is turned on, and stays on this device', () => {
    expect(normalizeSettings({}).listAutoSpeak).toBe(false);
    settings.listAutoSpeak = true;
    expect('listAutoSpeak' in syncPayload(settings)).toBe(false);
    applyRemoteSettings({ listAutoSec: 3 });
    expect(settings.listAutoSpeak).toBe(true);
    settings.listAutoSpeak = false;
  });
});
