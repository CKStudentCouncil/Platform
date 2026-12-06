const ID_CHARACTERS = 'abcdefghijklmnopqrstuvwxyz0123456789';

/** Random lowercase letters and digits, for the document IDs of things people create by hand. */
export function generateRandomText(length: number): string {
  let result = '';
  for (let i = 0; i < length; i++) {
    result += ID_CHARACTERS.charAt(Math.floor(Math.random() * ID_CHARACTERS.length));
  }
  return result;
}

/** A display name without the `ck12345678` school-number prefix Google accounts carry. */
export function cleanseName(name: string | null | undefined): string | null {
  return name?.replace(/ck[0-9]+/, '') ?? null;
}

/**
 * Makes a value safe to place inside an HTML string. Use it on anything that is not written by this
 * app (class names, titles, votable choices) before it goes into a dialog rendered as HTML or into an
 * exported document. `String()` matches the conversion `Array.prototype.join` applies.
 */
export function escapeHtml(value: unknown): string {
  return String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
