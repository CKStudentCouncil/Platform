import { describe, expect, it } from 'vitest';
import { blockJavascriptUrl, getGoogleFileEmbed } from './urls';

describe('blockJavascriptUrl', () => {
  it.each([
    ['plain', 'javascript:alert(1)'],
    ['upper case', 'JAVASCRIPT:alert(1)'],
    ['mixed case', 'JaVaScRiPt:alert(1)'],
    ['leading whitespace', '   javascript:alert(1)'],
    ['leading control characters', '\u0001\u0002javascript:alert(1)'],
    ['a tab inside the scheme', 'java\tscript:alert(1)'],
    ['a newline inside the scheme', 'java\nscript:alert(1)'],
  ])('blocks %s', (_label, url) => {
    expect(blockJavascriptUrl(url)).toBeUndefined();
  });

  it.each([
    'https://example.com/file.pdf',
    'http://example.com',
    'mailto:someone@example.com',
    '/relative/path',
    'relative.pdf',
    'https://example.com/?next=javascript:alert(1)',
    'https://example.com/#javascript:alert(1)',
  ])('keeps %s', (url) => {
    expect(blockJavascriptUrl(url)).toBe(url);
  });

  it('passes an empty or missing url through', () => {
    expect(blockJavascriptUrl('')).toBe('');
    expect(blockJavascriptUrl(undefined)).toBeUndefined();
  });
});

describe('getGoogleFileEmbed', () => {
  it('maps a Drive file link to its preview', () => {
    expect(getGoogleFileEmbed('https://drive.google.com/file/d/abc123/view?usp=sharing')).toBe('https://drive.google.com/file/d/abc123/preview');
  });

  it.each(['document', 'spreadsheets', 'presentation'])('maps a Docs %s link to its preview', (kind) => {
    expect(getGoogleFileEmbed(`https://docs.google.com/${kind}/d/xyz789/edit?tab=t.0`)).toBe('https://drive.google.com/file/d/xyz789/preview');
  });

  it('passes any other link through, unchanged', () => {
    expect(getGoogleFileEmbed('https://example.com/file.pdf')).toBe('https://example.com/file.pdf');
  });

  it('blocks a javascript: link rather than passing it to the preview iframe', () => {
    expect(getGoogleFileEmbed('javascript:alert(1)')).toBeUndefined();
  });
});
