import { describe, expect, it } from 'vitest';
import { buildRegister } from './register';

const flat = (rows: ReturnType<typeof buildRegister>) => rows.map((row) => [row.label, row.seats.map((seat) => `${seat.clazz}:${seat.status}`)]);

describe('buildRegister', () => {
  it('groups classes by grade in numeric order', () => {
    expect(flat(buildRegister(['210', '101', '302', '102'], [], []))).toEqual([
      ['高一', ['101:pending', '102:pending']],
      ['高二', ['210:pending']],
      ['高三', ['302:pending']],
    ]);
  });

  it('marks who is present and who is excused, and counts an attendee as present even if excused', () => {
    expect(flat(buildRegister(['101', '102', '103'], ['101', '103'], ['102', '103']))).toEqual([['高一', ['101:present', '102:excused', '103:present']]]);
  });

  it('keeps a signed-in or excused class that the roster does not list, and drops blanks and repeats', () => {
    expect(flat(buildRegister(['101', '101', ''], ['321'], ['221']))).toEqual([
      ['高一', ['101:pending']],
      ['高二', ['221:excused']],
      ['高三', ['321:present']],
    ]);
  });

  it('puts classes that are not three digits under 其他, after the grades', () => {
    expect(flat(buildRegister(['議長', '101', '1234'], [], []))).toEqual([
      ['高一', ['101:pending']],
      ['其他', ['1234:pending', '議長:pending']],
    ]);
  });

  it('is empty without any class', () => {
    expect(buildRegister([], [], [])).toEqual([]);
  });
});
