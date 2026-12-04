/*
 * Keeps the user's settings in their Google Sheet (through the server) and on this device:
 *  - after login (and when the app starts already logged in) the saved settings are pulled and replace the local ones;
 *    when the server has none yet, the local ones are uploaded (first time);
 *  - every change is pushed ~1 s later. A change the server could not take stays marked "unsent" on this device and
 *    is pushed again (the next login or change) instead of being overwritten by the older copy on the server.
 * The web-only tooltip switch is not synced.
 */
import { nextTick, watch } from 'vue';
import { api } from './api';
import { auth, isLoggedIn } from './auth';
import { applyRemoteSettings, loadSettingsForCurrentUser, settings, syncPayload, type Language } from './settings';

const PUSH_DELAY_MS = 1000;
const UNSENT_KEY = 'flashmobile.settingsUnsent'; // the user whose latest change has not reached the server yet

let applying = false; // true while the server's copy is being written into settings (must not be pushed back)
let timer: ReturnType<typeof setTimeout> | null = null;
let pulledFor = ''; // the user whose settings were pulled in this page
let localFor = ''; // the user whose own local copy was taken in this page (each user has a copy of their own)
/* The language picked on the login screen: it wins over the user's saved language, and is pushed to the server once the
   settings have been pulled, so Settings shows the same language. */
let pendingLanguage: Language | null = null;

export function setLoginLanguage(language: Language | null): void {
  pendingLanguage = language;
}

const unsentFor = (): string => {
  try {
    return localStorage.getItem(UNSENT_KEY) ?? '';
  } catch {
    return '';
  }
};

function markUnsent(user: string | null): void {
  try {
    if (user) localStorage.setItem(UNSENT_KEY, user);
    else localStorage.removeItem(UNSENT_KEY);
  } catch {
    /* storage unavailable: the change is still pushed while the page is open */
  }
}

async function push(): Promise<void> {
  const user = auth.user;
  if (!isLoggedIn()) return;
  try {
    await api.putSettings(syncPayload(settings));
    if (unsentFor() === user) markUnsent(null);
  } catch {
    markUnsent(user); // offline / server asleep: pushed again later
  }
}

function schedulePush(): void {
  if (!isLoggedIn()) return;
  markUnsent(auth.user);
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void push();
  }, PUSH_DELAY_MS);
}

/** Sets the login choice on the reactive settings (for the session) and marks it to be pushed. */
async function applyPendingLanguage(user: string): Promise<boolean> {
  if (!pendingLanguage) return false;
  applying = true;
  settings.language = pendingLanguage;
  pendingLanguage = null;
  await nextTick();
  applying = false;
  markUnsent(user);
  return true;
}

async function pull(): Promise<void> {
  if (!isLoggedIn() || pulledFor === auth.user) return;
  const user = auth.user;
  if (localFor !== user) {
    // Take this user's own copy first (or the defaults), never the previous user's copy that is still in the reactive object.
    localFor = user;
    applying = true; // this is not a change to push
    const hadCopy = loadSettingsForCurrentUser();
    if (!hadCopy && unsentFor() === user) markUnsent(null); // the copy that marker spoke for no longer exists
    if (pendingLanguage) settings.language = pendingLanguage; // show the login choice while the server copy is fetched
    await nextTick();
    applying = false;
  }
  try {
    const remote = await api.getSettings();
    if (user !== auth.user) return; // logged out / switched while waiting
    pulledFor = user;
    if (unsentFor() === user || !remote.settings) {
      await applyPendingLanguage(user);
      await push(); // our copy is newer, or the server has nothing yet
      return;
    }
    applying = true;
    applyRemoteSettings(remote.settings);
    await nextTick(); // let the watcher below see (and ignore) this change
    applying = false;
    if (await applyPendingLanguage(user)) await push(); // the language chosen at login wins over the saved one
  } catch {
    applying = false; // keep the local settings; tried again at the next login
  }
}

export function startSettingsSync(): void {
  watch(
    settings,
    () => {
      if (!applying) schedulePush();
    },
    { deep: true, flush: 'post' }
  );
  watch(() => auth.token, () => {
    if (!auth.token) {
      pulledFor = '';
      localFor = '';
    }
    void pull();
  });
  void pull();
}
