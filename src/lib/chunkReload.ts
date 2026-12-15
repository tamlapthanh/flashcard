import { ref } from 'vue';
import type { Router } from 'vue-router';

/*
 * Screens loaded on demand (router.ts): after a deploy an open page may still ask for a file of the old build, which is gone.
 * The app then reloads once, to the new build, at the screen being opened. The flag in sessionStorage holds that screen's path:
 * while it is there no second automatic reload happens, and the app shows ScreenLoadError (Retry) instead of an empty page.
 */
const RELOAD_KEY = 'flashmobile.chunkReload';

/** The path of the screen whose file could not be loaded, even after the reload; null = nothing wrong. */
export const failedScreen = ref<string | null>(null);

/* The messages browsers and Vite give when a screen's file cannot be loaded. */
const CHUNK_ERRORS = [
  /Failed to fetch dynamically imported module/i, // Chrome, Edge
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
  /Unable to preload CSS for /i, // Vite: the stylesheet of the screen
  /Failed to load module script.*MIME type/is, // a host that answers a missing file with a web page
  /is not a valid JavaScript MIME type/i // the same, Safari
];

export function isChunkError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return CHUNK_ERRORS.some((re) => re.test(message));
}

const clearFlag = (): void => sessionStorage.removeItem(RELOAD_KEY);

function reloadAt(path: string): void {
  window.location.hash = path;
  window.location.reload();
}

/** The Retry button (and the phone coming back online): a fresh start, so the automatic reload may happen again too. */
export function retryScreen(): void {
  const path = failedScreen.value;
  clearFlag();
  if (path !== null) reloadAt(path);
}

export function installChunkReload(router: Router): void {
  router.onError((err, to) => {
    if (!isChunkError(err)) return;
    if (sessionStorage.getItem(RELOAD_KEY) !== null) {
      failedScreen.value = to.fullPath;
      return;
    }
    sessionStorage.setItem(RELOAD_KEY, to.fullPath);
    reloadAt(to.fullPath);
  });
  router.afterEach((to, _from, failure) => {
    if (failure) return;
    failedScreen.value = null;
    if (sessionStorage.getItem(RELOAD_KEY) === to.fullPath) clearFlag(); // only the screen that failed: another one opening proves nothing
  });
  window.addEventListener('online', retryScreen);
  // Only a page the browser kept and brought back: pageshow also follows every normal load, and clearing the flag there
  // (right after the automatic reload) would let the reloads go on forever.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) clearFlag();
  });
}
