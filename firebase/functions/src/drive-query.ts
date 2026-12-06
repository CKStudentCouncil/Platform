/** Drive's query language only escapes backslashes and single quotes inside a string literal. */
export function escapeDriveQueryValue(value: string): string {
  return value.replace(/[\\']/g, (match) => `\\${match}`);
}
