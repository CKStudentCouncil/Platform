/*
 * How dates are written on screen. `toLocaleString()` with no locale follows the browser, which put
 * "1/3/2027, 12:57:53 PM" in the middle of a Chinese interface.
 */

const DATE: Intl.DateTimeFormatOptions = { year: 'numeric', month: 'numeric', day: 'numeric' };
const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit', hour12: false };

/** ICU puts a thin space between date and time in some versions and not others; a plain one everywhere. */
const plain = (text: string) => text.replace(/\s+/g, ' ');

/** e.g. `2026/12/25 14:05`; `—` for a date that is missing or invalid. */
export function formatDateTime(value: Date | null | undefined): string {
  if (!value || Number.isNaN(value.valueOf())) return '—';
  return plain(value.toLocaleString('zh-TW', { ...DATE, ...TIME }));
}

/** e.g. `2026/12/25`. */
export function formatDate(value: Date | null | undefined): string {
  if (!value || Number.isNaN(value.valueOf())) return '—';
  return value.toLocaleDateString('zh-TW', DATE);
}

/** e.g. `12月25日 週五 14:05`, for a meeting that is coming up. */
export function formatMeetingTime(value: Date | null | undefined): string {
  if (!value || Number.isNaN(value.valueOf())) return '—';
  return plain(value.toLocaleString('zh-TW', { month: 'long', day: 'numeric', weekday: 'short', ...TIME }));
}

/** A rate between 0 and 1 as a percentage, or `—` before anything has been counted. */
export function formatRate(rate: number): string {
  return Number.isFinite(rate) ? `${(rate * 100).toFixed(1)}%` : '—';
}
