import { describe, expect, it } from 'vitest';
import { cleanseName, escapeHtml, generateRandomText } from './text';

describe('generateRandomText', () => {
  it('has the length asked for, from lowercase letters and digits only', () => {
    const text = generateRandomText(40);
    expect(text).toHaveLength(40);
    expect(text).toMatch(/^[a-z0-9]{40}$/);
  });

  it('is empty for length 0', () => {
    expect(generateRandomText(0)).toBe('');
  });

  it('does not repeat itself', () => {
    expect(new Set(Array.from({ length: 50 }, () => generateRandomText(20))).size).toBe(50);
  });
});

describe('cleanseName', () => {
  it('removes the school-number prefix Google accounts carry', () => {
    expect(cleanseName('ck11200123 王小明')).toBe(' 王小明');
  });

  it('leaves a name without the prefix alone', () => {
    expect(cleanseName('王小明')).toBe('王小明');
  });

  it('is null for a missing name', () => {
    expect(cleanseName(null)).toBeNull();
    expect(cleanseName(undefined)).toBeNull();
  });
});

describe('escapeHtml', () => {
  it('escapes the characters that can open a tag or close an attribute', () => {
    expect(escapeHtml(`<img src="x" onerror='alert(1)'> & more`)).toBe('&lt;img src=&quot;x&quot; onerror=&#39;alert(1)&#39;&gt; &amp; more');
  });

  it('escapes an ampersand once, not again inside what it just wrote', () => {
    expect(escapeHtml('&lt;')).toBe('&amp;lt;');
  });

  it('converts a non-string the way join does', () => {
    expect(escapeHtml(12)).toBe('12');
    expect(escapeHtml(null)).toBe('null');
    expect(escapeHtml(undefined)).toBe('undefined');
  });

  it('leaves ordinary text, including Chinese, untouched', () => {
    expect(escapeHtml('同意、反對 123')).toBe('同意、反對 123');
  });
});
