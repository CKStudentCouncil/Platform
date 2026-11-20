export const MEETING_ACCESS_VERSION = 2;

export function generateMeetingPasscode(registration: boolean): string {
  const digits = Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => byte.toString(16).padStart(2, '0')).join('');
  return registration ? `reg${digits}` : digits;
}
