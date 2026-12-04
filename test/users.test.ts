import { describe, expect, it } from 'vitest';
import { cleanNewUserName, MAX_PASSWORD_CHARS, normalizeUserName, USER_NAME_PATTERN, validPassword, validUserName } from '../src/lib/users';

describe('user names', () => {
  it('trims and lower-cases', () => {
    expect(normalizeUserName('  Alice ')).toBe('alice');
    expect(validUserName(' Alice ')).toBe(true);
    expect(cleanNewUserName(' Bob_2 ')).toBe('bob_2');
  });

  it('accepts the letters, digits and separators the server accepts', () => {
    for (const name of ['a', 'alice', 'a.b', 'a_b', 'a-b', 'a1', 'x'.repeat(32)]) expect(validUserName(name), name).toBe(true);
  });

  it('rejects spaces, empty names, a leading separator and anything too long', () => {
    for (const name of ['', '   ', 'a b', '.alice', '-alice', '_alice', 'alice@home', 'a/b', 'x'.repeat(33)]) {
      expect(validUserName(name), name).toBe(false);
    }
    expect(USER_NAME_PATTERN.test('x'.repeat(32))).toBe(true);
    expect(cleanNewUserName('bad name')).toBe('');
  });
});

describe('passwords', () => {
  it('accepts 6 to 200 characters, without trimming', () => {
    expect(validPassword('123456')).toBe(true);
    expect(validPassword(' 1234 ')).toBe(true); // the spaces are part of the password
    expect(validPassword('x'.repeat(MAX_PASSWORD_CHARS))).toBe(true);
  });

  it('rejects shorter and longer ones', () => {
    expect(validPassword('12345')).toBe(false);
    expect(validPassword('')).toBe(false);
    expect(validPassword('x'.repeat(MAX_PASSWORD_CHARS + 1))).toBe(false);
  });
});
