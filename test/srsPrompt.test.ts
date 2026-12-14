import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dismissSrsPrompt, srsPromptDismissed } from '../src/lib/srsPrompt';

beforeEach(() => {
  const map = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => void map.set(k, String(v)),
    removeItem: (k: string) => void map.delete(k)
  });
});

describe('the SRS suggestion card', () => {
  it('shows until the user picks "Later", per user', () => {
    expect(srsPromptDismissed('alice')).toBe(false);
    dismissSrsPrompt('alice');
    expect(srsPromptDismissed('alice')).toBe(true);
    expect(srsPromptDismissed('bob')).toBe(false);
  });

  it('without storage it simply shows', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('no storage');
      },
      setItem: () => {
        throw new Error('no storage');
      }
    });
    expect(srsPromptDismissed('alice')).toBe(false);
    expect(() => dismissSrsPrompt('alice')).not.toThrow();
  });
});
