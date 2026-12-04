/*
 * Which cards on the Users screen are folded. This is a preference of this browser, not a setting of the account: it is
 * kept in localStorage so it survives leaving the screen (create a user, open a sheet, even reload) and is never synced.
 */
const KEY = 'flashmobile.usersFold';

function readAll(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, boolean>) : {};
  } catch {
    return {}; // no storage (private mode) or a broken value: every card stays open
  }
}

export function isCardFolded(id: string): boolean {
  return readAll()[id] === true;
}

export function setCardFolded(id: string, folded: boolean): void {
  try {
    const all = readAll();
    all[id] = folded;
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* no storage: the choice only lasts while the card is on screen */
  }
}
