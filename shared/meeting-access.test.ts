import { describe, expect, it } from 'vitest';
import { generateMeetingPasscode } from './meeting-access';

describe('generateMeetingPasscode', () => {
  it('is twelve hex digits for an attendance passcode', () => {
    expect(generateMeetingPasscode(false)).toMatch(/^[0-9a-f]{12}$/);
  });

  it('is the same twelve hex digits behind `reg` for a registration passcode', () => {
    expect(generateMeetingPasscode(true)).toMatch(/^reg[0-9a-f]{12}$/);
  });

  it('does not repeat itself', () => {
    const passcodes = new Set(Array.from({ length: 50 }, () => generateMeetingPasscode(false)));
    expect(passcodes.size).toBe(50);
  });
});
