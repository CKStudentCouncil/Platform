import { describe, expect, it } from 'vitest';
import { escapeDriveQueryValue } from './drive-query';

describe('escapeDriveQueryValue', () => {
  it('escapes a single quote, which would otherwise end the string literal', () => {
    expect(escapeDriveQueryValue("O'Brien")).toBe("O\\'Brien");
  });

  it('escapes a backslash, which would otherwise escape what follows it', () => {
    expect(escapeDriveQueryValue('a\\b')).toBe('a\\\\b');
  });

  it('keeps a value from breaking out of the query it is placed in', () => {
    const hostile = "x' or name contains 'secret";
    const query = `name = '${escapeDriveQueryValue(hostile)}' and trashed = false`;
    expect(query).toBe("name = 'x\\' or name contains \\'secret' and trashed = false");
  });

  it('escapes a backslash before a quote, not the escape it just added', () => {
    expect(escapeDriveQueryValue("\\'")).toBe("\\\\\\'");
  });

  it('leaves everything else alone, including Chinese and double quotes', () => {
    expect(escapeDriveQueryValue('79-1 第一次班代大會 "草案"')).toBe('79-1 第一次班代大會 "草案"');
    expect(escapeDriveQueryValue('')).toBe('');
  });
});
