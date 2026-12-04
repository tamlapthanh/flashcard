/*
 * "Last login" as a short line for the user list: today/yesterday with the time, how many days ago, or the date.
 * The server stores an ISO time (UTC); this works in the reader's local calendar.
 */
export type LastLogin =
  | { kind: 'never' }
  | { kind: 'today'; time: string }
  | { kind: 'yesterday'; time: string }
  | { kind: 'days'; days: number }
  | { kind: 'date'; date: string };

const time = (d: Date, locale: string): string => d.toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
const date = (d: Date, locale: string): string => d.toLocaleDateString(locale);

const startOfDay = (d: Date): number => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function describeLastLogin(iso: string | null | undefined, now = new Date(), locale = 'vi-VN'): LastLogin {
  if (!iso) return { kind: 'never' };
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return { kind: 'never' };
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  if (days <= 0) return { kind: 'today', time: time(at, locale) };
  if (days === 1) return { kind: 'yesterday', time: time(at, locale) };
  if (days < 7) return { kind: 'days', days };
  return { kind: 'date', date: date(at, locale) };
}
