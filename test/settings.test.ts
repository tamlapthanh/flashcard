import { describe, expect, it } from 'vitest';
import { applyRemoteSettings, normalizeSettings, settings, STROKE_TOLERANCE, syncPayload } from '../src/settings';

const norm = (input: Record<string, unknown>, ...rest: [boolean?, ('strict' | 'normal' | 'loose')?]) => normalizeSettings({ dark: false, ...input }, ...rest);

describe('theme', () => {
  it('maps the old dark switch to a theme, so an existing choice is kept', () => {
    expect(normalizeSettings({ dark: true }).theme).toBe('dark');
    expect(normalizeSettings({ dark: false }).theme).toBe('light');
  });

  it('keeps one of the three themes and defaults to light', () => {
    expect(normalizeSettings({ theme: 'soft-mint' }).theme).toBe('soft-mint');
    expect(normalizeSettings({ theme: 'ocean-blue' }).theme).toBe('ocean-blue');
    expect(normalizeSettings({ theme: 'dark' }).theme).toBe('dark');
    expect(normalizeSettings({ theme: 'weird', dark: true }).theme).toBe('dark'); // an unknown theme falls back to the old switch
    expect(normalizeSettings({}).theme).toBe('light');
  });

  it('is synced with the user, and the old dark key is no longer sent', () => {
    settings.theme = 'soft-mint';
    const sent = syncPayload(settings) as Record<string, unknown>;
    expect(sent.theme).toBe('soft-mint');
    expect('dark' in sent).toBe(false);
    settings.theme = 'light';
  });
});

describe('stroke strictness', () => {
  it('is "normal" unless a valid value is given', () => {
    expect(norm({}).strokeStrictness).toBe('normal');
    expect(norm({ strokeStrictness: 'loose' }).strokeStrictness).toBe('loose');
    expect(norm({ strokeStrictness: 'strict' }).strokeStrictness).toBe('strict');
    expect(norm({ strokeStrictness: 'wild' }).strokeStrictness).toBe('normal');
    expect(norm({ strokeStrictness: 3 }).strokeStrictness).toBe('normal');
  });

  it('a value that is missing falls back to the one passed in (the local one, when the server sent settings without it)', () => {
    expect(norm({}, true, 'loose').strokeStrictness).toBe('loose');
    expect(norm({ strokeStrictness: 'strict' }, true, 'loose').strokeStrictness).toBe('strict');
  });

  it('is a setting of this device: not sent to the server, and not replaced by what the server holds', () => {
    settings.strokeStrictness = 'loose';
    const sent = syncPayload(settings) as Record<string, unknown>;
    expect('strokeStrictness' in sent).toBe(false);
    expect('showTooltips' in sent).toBe(false);
    expect(sent.autoFrontSec).toBeDefined(); // the rest still goes

    applyRemoteSettings({ theme: 'dark' }); // the server's copy knows nothing about it
    expect(settings.strokeStrictness).toBe('loose');
    expect(settings.theme).toBe('dark');
    settings.strokeStrictness = 'normal';
    settings.theme = 'light';
  });

  it('maps to a tolerance: strict is tighter than normal, loose is more forgiving', () => {
    expect(STROKE_TOLERANCE.normal).toBe(1);
    expect(STROKE_TOLERANCE.strict).toBeLessThan(1);
    expect(STROKE_TOLERANCE.loose).toBeGreaterThan(1);
  });
});

describe('daily goal', () => {
  it('is off by default, keeps one of the offered goals, and is synced with the user', () => {
    expect(norm({}).dailyGoal).toBe(0);
    expect(norm({ dailyGoal: 30 }).dailyGoal).toBe(30);
    expect(norm({ dailyGoal: 37 }).dailyGoal).toBe(0); // not one of the choices
    expect(norm({ dailyGoal: '30' }).dailyGoal).toBe(0);
    expect(syncPayload(norm({ dailyGoal: 50 }))).toHaveProperty('dailyGoal', 50);
  });
});

describe('new words a day', () => {
  it('is 10 by default, keeps one of the offered numbers, and is synced with the user', () => {
    expect(norm({}).newPerDay).toBe(10);
    expect(norm({ newPerDay: 0 }).newPerDay).toBe(0);
    expect(norm({ newPerDay: 20 }).newPerDay).toBe(20);
    expect(norm({ newPerDay: 7 }).newPerDay).toBe(10); // not one of the choices
    expect(norm({ newPerDay: '5' }).newPerDay).toBe(10);
    expect(syncPayload(norm({ newPerDay: 5 }))).toHaveProperty('newPerDay', 5);
  });
});

describe('study by ear', () => {
  it('is off by default (flip cards), keeps a yes / no, and is synced with the user', () => {
    expect(norm({}).studyListen).toBe(false);
    expect(norm({ studyListen: true }).studyListen).toBe(true);
    expect(norm({ studyListen: 'yes' }).studyListen).toBe(false);
    expect(syncPayload(norm({ studyListen: true }))).toHaveProperty('studyListen', true);
  });

  it('asks for the meaning unless another known way is saved, and that is synced too', () => {
    expect(norm({}).listenAsk).toBe('meaning');
    expect(norm({ listenAsk: 'nope' }).listenAsk).toBe('meaning');
    expect(syncPayload(norm({ listenAsk: 'recall' }))).toHaveProperty('listenAsk', 'recall');
  });
});
