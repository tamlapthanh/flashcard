/* Rules for the admin's user screen. The server checks them again; these only give the form a clear answer. */

export const USER_NAME_PATTERN = /^[a-z0-9][a-z0-9._-]{0,31}$/;
export const USER_NAME_HINT = '1-32 characters: lowercase letters, digits, dot, underscore or hyphen; no spaces';
export const MIN_PASSWORD_CHARS = 6;
export const MAX_PASSWORD_CHARS = 200;

/** What the server stores: trim, lower-case. */
export const normalizeUserName = (value: string): string => value.trim().toLowerCase();

export const validUserName = (value: string): boolean => USER_NAME_PATTERN.test(normalizeUserName(value));

/** The password is used exactly as typed (spaces count); only the length is checked. */
export const validPassword = (value: string): boolean => value.length >= MIN_PASSWORD_CHARS && value.length <= MAX_PASSWORD_CHARS;

/** The name a rename would produce, trimmed and lower-cased (empty when it is not acceptable). */
export const cleanNewUserName = (value: string): string => {
  const name = normalizeUserName(value);
  return USER_NAME_PATTERN.test(name) ? name : '';
};
