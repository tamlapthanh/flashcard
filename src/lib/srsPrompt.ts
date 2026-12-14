/*
 * The card on the deck screen that suggests turning on spaced repetition (SRS is off by default). "Later" hides it for good on
 * this device, per user (it is not a setting, so the server does not need to know it); turning SRS on hides it too.
 */

const KEY = (user: string): string => `flashmobile.srsPrompt.${user}`;

/** Whether this user chose "Later" on this device. */
export function srsPromptDismissed(user: string): boolean {
  try {
    return localStorage.getItem(KEY(user)) === 'later';
  } catch {
    return false;
  }
}

/** Remembers "Later" for this user on this device. */
export function dismissSrsPrompt(user: string): void {
  try {
    localStorage.setItem(KEY(user), 'later');
  } catch {
    /* storage unavailable: the card is hidden until the page is opened again */
  }
}
