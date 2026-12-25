import { describe, expect, it } from 'vitest';
import { formatDate, formatDateTime, formatMeetingTime, formatRate } from './format';

const afternoon = new Date(2026, 11, 25, 14, 5, 9);

describe('dates on screen', () => {
  it('writes them in the Chinese order with a 24-hour clock and no seconds', () => {
    expect(formatDateTime(afternoon)).toBe('2026/12/25 14:05');
    expect(formatDate(afternoon)).toBe('2026/12/25');
    expect(formatMeetingTime(afternoon)).toMatch(/^12月25日.*五.*14:05$/);
  });

  it('writes a dash for a date that is missing or invalid', () => {
    for (const format of [formatDate, formatDateTime, formatMeetingTime]) {
      expect(format(undefined)).toBe('—');
      expect(format(null)).toBe('—');
      expect(format(new Date('nonsense'))).toBe('—');
    }
  });
});

describe('formatRate', () => {
  it('writes a percentage, or a dash when nothing has been counted', () => {
    expect(formatRate(0)).toBe('0.0%');
    expect(formatRate(2 / 3)).toBe('66.7%');
    expect(formatRate(1)).toBe('100.0%');
    expect(formatRate(NaN)).toBe('—');
    expect(formatRate(Infinity)).toBe('—');
  });
});
