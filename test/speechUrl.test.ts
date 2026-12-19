import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchSpeech, me } from '../src/api';

afterEach(() => vi.unstubAllGlobals());

describe('the address of a spoken word', () => {
  it('changes with the voice, so the browser never replays the recording of the voice before', async () => {
    const urls: URL[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(new URL(url, 'http://localhost'));
      return new Response(new Uint8Array([1]));
    });
    Object.assign(me, { voiceProvider: 'elevenlabs', voiceVersion: 'v1' });
    await fetchSpeech('nhất', 'A', true, false, 'vi');
    Object.assign(me, { voiceProvider: 'google', voiceVersion: 'v2' });
    await fetchSpeech('nhất', 'A', true, false, 'vi');
    expect(urls[0]!.href).not.toBe(urls[1]!.href);
    expect(urls.map((u) => [u.searchParams.get('text'), u.searchParams.get('lang'), u.searchParams.get('v')])).toEqual([
      ['nhất', 'vi', 'elevenlabs:v1'],
      ['nhất', 'vi', 'google:v2']
    ]);
  });
});
