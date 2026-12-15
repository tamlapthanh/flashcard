import { describe, expect, it } from 'vitest';
import { isChunkError } from '../src/lib/chunkReload';

describe('isChunkError', () => {
  it.each([
    'Failed to fetch dynamically imported module: https://x.dev/assets/StatsView-abc.js',
    'error loading dynamically imported module: https://x.dev/assets/StatsView-abc.js',
    'Importing a module script failed.',
    'Unable to preload CSS for /assets/StatsView-abc.css',
    'Failed to load module script: Expected a JavaScript-or-Wasm module script but the server responded with a MIME type of "text/html".',
    "'text/html' is not a valid JavaScript MIME type."
  ])('knows a missing screen file: %s', (message) => {
    expect(isChunkError(new TypeError(message))).toBe(true);
  });

  it.each(['Failed to fetch', 'error loading the deck', "Cannot read properties of undefined (reading 'id')"])('leaves other errors alone: %s', (message) => {
    expect(isChunkError(new Error(message))).toBe(false);
  });
});
