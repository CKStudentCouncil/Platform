import { describe, expect, it } from 'vitest';
import { REIGN_YEAR_BASE } from './constants';
import { getReign, schoolEmailFromSchoolNumber } from './utils';

describe('schoolEmailFromSchoolNumber', () => {
  it('prefixes the school number and uses the school domain', () => {
    expect(schoolEmailFromSchoolNumber('11200123')).toBe('ck11200123@gl.ck.tp.edu.tw');
  });

  it('drops one zero from numbers that start with 11100, as the school does when it issues the address', () => {
    expect(schoolEmailFromSchoolNumber('11100123')).toBe('ck1110123@gl.ck.tp.edu.tw');
  });

  it('only rewrites the 11100 prefix, not the same digits further in', () => {
    expect(schoolEmailFromSchoolNumber('21110099')).toBe('ck21110099@gl.ck.tp.edu.tw');
  });
});

describe('getReign', () => {
  // The school year starts in August; the first half of each reign runs until January, the second until July.
  const year = 2025 - REIGN_YEAR_BASE;

  it.each([
    ['August', new Date(2025, 7, 1), `${year}-1`],
    ['December', new Date(2025, 11, 31), `${year}-1`],
    ['January belongs to the first half of the reign that began the August before', new Date(2026, 0, 15), `${year}-1`],
    ['February', new Date(2026, 1, 1), `${year}-2`],
    ['July', new Date(2026, 6, 31), `${year}-2`],
  ])('%s', (_label, date, expected) => {
    expect(getReign(date)).toBe(expected);
  });

  it('starts a new reign number each August', () => {
    expect(getReign(new Date(2026, 6, 31))).toBe(`${year}-2`);
    expect(getReign(new Date(2026, 7, 1))).toBe(`${year + 1}-1`);
  });
});
