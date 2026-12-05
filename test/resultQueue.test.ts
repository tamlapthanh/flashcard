import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/* The study-result queue is kept per user: a result answered by one user must never go out with the token of another who signs
   in later on the same device (REVIEW.md #3). */

class MemoryStorage {
  private readonly map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  keys(): string[] {
    return [...this.map.keys()];
  }
}

type Sent = { token: string | null; body: { wordId: string } };

let storage: MemoryStorage;
let sent: Sent[];
let online: boolean;

beforeEach(() => {
  vi.resetModules();
  storage = new MemoryStorage();
  sent = [];
  online = true;
  vi.stubGlobal('localStorage', storage);
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    if (!online) throw new TypeError('offline');
    const headers = init.headers as Record<string, string>;
    const parsed = JSON.parse(String(init.body)) as { wordId: string };
    if (parsed.wordId === 'bad') return new Response(JSON.stringify({ error: 'bad result' }), { status: 400 });
    sent.push({ token: headers.authorization ?? null, body: parsed });
    return new Response(JSON.stringify({ progress: null, srs: null }), { status: 200, headers: { 'content-type': 'application/json' } });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function load() {
  const auth = await import('../src/auth');
  const api = await import('../src/api');
  return { ...auth, ...api };
}

// The first import of api.ts (vue, i18n...) after resetModules can take several seconds when the whole suite runs at once.
describe('the study-result queue', { timeout: 30_000 }, () => {
  it('keeps the results of one user away from the next user of the device', async () => {
    const { setSession, clearSession, submitResult, pendingResults, flushResults } = await load();
    setSession('token-a', 'alice');
    online = false;
    expect(await submitResult('w1', 'learned')).toBe(false);
    expect(pendingResults()).toBe(1);

    clearSession();
    setSession('token-b', 'bob');
    online = true;
    expect(pendingResults()).toBe(0); // alice's result is not bob's
    expect(await flushResults()).toBe(true);
    expect(sent).toEqual([]);

    // alice comes back: her own result goes out with her own token
    clearSession();
    setSession('token-a', 'alice');
    expect(pendingResults()).toBe(1);
    expect(await flushResults()).toBe(true);
    expect(sent).toEqual([{ token: 'Bearer token-a', body: expect.objectContaining({ wordId: 'w1' }) }]);
    expect(pendingResults()).toBe(0);
  });

  it('hands the old shared queue to the user signed in when the new version first runs', async () => {
    storage.setItem('flashmobile.auth', JSON.stringify({ token: 'token-a', user: 'alice' }));
    storage.setItem('flashmobile.queue', JSON.stringify([{ wordId: 'w9', result: 'again', at: '2026-12-01T00:00:00.000Z' }]));
    const { pendingResults, flushResults } = await load();
    expect(pendingResults()).toBe(1);
    expect(storage.getItem('flashmobile.queue')).toBeNull();
    expect(await flushResults()).toBe(true);
    expect(sent).toEqual([{ token: 'Bearer token-a', body: expect.objectContaining({ wordId: 'w9' }) }]);
  });

  it('drops the old shared queue when nobody is signed in (it cannot be told whose it is)', async () => {
    storage.setItem('flashmobile.queue', JSON.stringify([{ wordId: 'w9', result: 'again', at: '2026-12-01T00:00:00.000Z' }]));
    const { pendingResults, setSession, flushResults } = await load();
    expect(pendingResults()).toBe(0);
    expect(storage.getItem('flashmobile.queue')).toBeNull();
    setSession('token-b', 'bob');
    expect(await flushResults()).toBe(true);
    expect(sent).toEqual([]);
  });

  it('drops a result the server refuses as bad (400) instead of blocking the ones after it', async () => {
    const { setSession, submitResult, pendingResults } = await load();
    setSession('token-a', 'alice');
    online = false;
    await submitResult('bad', 'learned');
    await submitResult('w2', 'learned');
    online = true;
    const { flushResults } = await import('../src/api');
    expect(await flushResults()).toBe(true);
    expect(sent.map((x) => x.body.wordId)).toEqual(['w2']);
    expect(pendingResults()).toBe(0);
  });
});
