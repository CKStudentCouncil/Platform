import { describe, expect, it } from 'vitest';
import { ROOT_USER_ID } from '../../../shared/constants';
import { Role } from '../../../shared/models';
import { deletableAccountUid, parseClaimsUpdate, parseNewAccount, parseNewAccounts, parseRole, validateRegistration } from './validation';

const CHAIR = Role.Chair.valueOf();
const ROOT = Number.POSITIVE_INFINITY;

const account = (overrides: Record<string, unknown> = {}) => ({
  name: '王小明',
  email: 'ck11200123@gl.ck.tp.edu.tw',
  schoolNumber: '11200123',
  clazz: '101',
  seatNumber: '5',
  role: Role.ClassRep,
  ...overrides,
});

const codeOf = (action: () => unknown) => {
  try {
    action();
  } catch (error) {
    return (error as { code?: string }).code;
  }
  return undefined;
};

describe('parseRole', () => {
  it.each([Role.OtherDepartment, Role.ClassRep, Role.Secretary, Role.ViceChair, Role.Chair])('lets a Chair hand out %i', (role) => {
    expect(parseRole(role, CHAIR)).toBe(role);
  });

  it('refuses a role above the caller’s own, so a Chair cannot make an Admin', () => {
    expect(codeOf(() => parseRole(Role.Admin, CHAIR))).toBe('permission-denied');
  });

  it('lets the root account hand out any role', () => {
    expect(parseRole(Role.Admin, ROOT)).toBe(Role.Admin);
  });

  it('lets an Admin hand out Admin', () => {
    expect(parseRole(Role.Admin, Role.Admin.valueOf())).toBe(Role.Admin);
  });

  it.each([
    ['Anonymous, which is never assigned', 0],
    ['a number that is no role', 75],
    ['a negative number', -1],
    ['NaN', NaN],
    ['a string', '50'],
    ['null', null],
    ['undefined', undefined],
    ['a boolean', true],
    ['an object', { valueOf: () => 50 }],
  ])('rejects %s as invalid, before comparing it with the caller', (_label, value) => {
    expect(codeOf(() => parseRole(value, ROOT))).toBe('invalid-argument');
  });
});

describe('parseNewAccount', () => {
  it('returns exactly the fields of an account', () => {
    expect(parseNewAccount(account(), CHAIR)).toEqual(account());
  });

  it('ignores fields the form sends beyond those, such as a uid', () => {
    expect(parseNewAccount({ ...account(), uid: ROOT_USER_ID, isAdmin: true }, CHAIR)).toEqual(account());
  });

  it('trims the email', () => {
    expect(parseNewAccount(account({ email: '  a@b.c  ' }), CHAIR).email).toBe('a@b.c');
  });

  it('lets officers have no class, seat or school number, as long as the fields are there', () => {
    expect(parseNewAccount(account({ clazz: '', seatNumber: '', schoolNumber: '', role: Role.Chair }), CHAIR)).toMatchObject({
      clazz: '',
      seatNumber: '',
      schoolNumber: '',
    });
  });

  it.each([
    ['nothing', undefined],
    ['null', null],
    ['an array', [account()]],
    ['a string', 'account'],
    ['no name', account({ name: undefined })],
    ['a blank name', account({ name: '   ' })],
    ['a name that is not a string', account({ name: 5 })],
    ['no email', account({ email: undefined })],
    ['an email without @', account({ email: 'nobody' })],
    ['a blank email', account({ email: ' ' })],
    ['no school number', account({ schoolNumber: undefined })],
    ['no class', account({ clazz: null })],
    ['a seat number that is a number', account({ seatNumber: 5 })],
    ['no role', account({ role: undefined })],
    ['a role that is no role', account({ role: 7 })],
  ])('rejects %s', (_label, data) => {
    expect(codeOf(() => parseNewAccount(data, CHAIR))).toBe('invalid-argument');
  });

  it('refuses a role above the caller’s own', () => {
    expect(codeOf(() => parseNewAccount(account({ role: Role.Admin }), CHAIR))).toBe('permission-denied');
  });
});

describe('parseNewAccounts', () => {
  it('parses every entry', () => {
    expect(parseNewAccounts([account(), account({ name: '李小華', email: 'b@c.d' })], CHAIR)).toHaveLength(2);
  });

  it('accepts an empty batch', () => {
    expect(parseNewAccounts([], CHAIR)).toEqual([]);
  });

  it('is rejected whole when one entry is bad, so none is created', () => {
    expect(codeOf(() => parseNewAccounts([account(), account({ email: 'nobody' })], CHAIR))).toBe('invalid-argument');
    expect(codeOf(() => parseNewAccounts([account(), account({ role: Role.Admin })], CHAIR))).toBe('permission-denied');
  });

  it.each([undefined, null, {}, 'accounts'])('needs a list, not %o', (data) => {
    expect(codeOf(() => parseNewAccounts(data, CHAIR))).toBe('invalid-argument');
  });
});

describe('parseClaimsUpdate', () => {
  it('returns the uid and only the claims named', () => {
    expect(parseClaimsUpdate({ uid: 'u1', claims: { role: Role.Secretary, clazz: '102' } }, CHAIR)).toEqual({
      uid: 'u1',
      changes: { role: Role.Secretary, clazz: '102' },
    });
  });

  it('keeps all four editable claims', () => {
    const claims = { role: Role.ClassRep, schoolNumber: '11200123', clazz: '101', seatNumber: '5' };
    expect(parseClaimsUpdate({ uid: 'u1', claims }, CHAIR).changes).toEqual(claims);
  });

  it('drops anything the caller adds, such as a claim the app never edits', () => {
    const { changes } = parseClaimsUpdate({ uid: 'u1', claims: { clazz: '101', realName: '假名', admin: true, role: undefined } }, CHAIR);
    expect(changes).toEqual({ clazz: '101' });
  });

  it('treats null and undefined as "leave unchanged", and an empty string as a real value', () => {
    expect(parseClaimsUpdate({ uid: 'u1', claims: { clazz: null, seatNumber: undefined, schoolNumber: '' } }, CHAIR).changes).toEqual({
      schoolNumber: '',
    });
  });

  it('refuses to raise someone above the caller’s own role', () => {
    expect(codeOf(() => parseClaimsUpdate({ uid: 'u1', claims: { role: Role.Admin } }, CHAIR))).toBe('permission-denied');
  });

  it.each([
    ['no request', undefined],
    ['no uid', { claims: {} }],
    ['a blank uid', { uid: ' ', claims: {} }],
    ['a uid that is not a string', { uid: 7, claims: {} }],
    ['no claims', { uid: 'u1' }],
    ['claims that are a list', { uid: 'u1', claims: [] }],
    ['a role that is no role', { uid: 'u1', claims: { role: 3 } }],
    ['a class that is not a string', { uid: 'u1', claims: { clazz: 101 } }],
  ])('rejects %s', (_label, data) => {
    expect(codeOf(() => parseClaimsUpdate(data, CHAIR))).toBe('invalid-argument');
  });
});

describe('deletableAccountUid', () => {
  it('returns an ordinary uid', () => {
    expect(deletableAccountUid('u1')).toBe('u1');
  });

  it('never lets the root account be deleted', () => {
    expect(codeOf(() => deletableAccountUid(ROOT_USER_ID))).toBe('permission-denied');
  });

  it.each([undefined, null, '', 7, {}])('needs an account ID, not %o', (uid) => {
    expect(codeOf(() => deletableAccountUid(uid))).toBe('invalid-argument');
  });
});

describe('validateRegistration', () => {
  const registration = (overrides: Record<string, unknown> = {}) => ({
    name: '王小明',
    clazz: '101',
    schoolNumber: '11200123',
    seatNumber: '5',
    ...overrides,
  });

  it('accepts what the registration form accepts', () => {
    expect(validateRegistration(registration())).toMatchObject({ name: '王小明', clazz: '101' });
  });

  it.each(['101', '110', '129', '201', '329'])('accepts class %s', (clazz) => {
    expect(codeOf(() => validateRegistration(registration({ clazz })))).toBeUndefined();
  });

  it.each(['001', '401', '130', '10', '1011', 'abc', '', '１０１', '10a'])('rejects class %s', (clazz) => {
    expect(codeOf(() => validateRegistration(registration({ clazz })))).toBe('invalid-argument');
  });

  it.each(['0', '5', '09'.slice(1), '12', '40', '99'])('accepts seat number %s', (seatNumber) => {
    expect(codeOf(() => validateRegistration(registration({ seatNumber })))).toBeUndefined();
  });

  it.each(['', '05', '100', '-1', 'a', '5 '])('rejects seat number %j', (seatNumber) => {
    expect(codeOf(() => validateRegistration(registration({ seatNumber })))).toBe('invalid-argument');
  });

  it.each(['1120012', '112001234', 'ck112001', '1120012a', ''])('rejects school number %j', (schoolNumber) => {
    expect(codeOf(() => validateRegistration(registration({ schoolNumber })))).toBe('invalid-argument');
  });

  it.each([
    ['no name', { name: undefined }],
    ['an empty name', { name: '' }],
    ['a name that is not a string', { name: 7 }],
  ])('rejects %s', (_label, overrides) => {
    expect(codeOf(() => validateRegistration(registration(overrides)))).toBe('invalid-argument');
  });

  it.each([undefined, null, 'register', 7])('rejects a request that is %o', (data) => {
    expect(codeOf(() => validateRegistration(data))).toBe('invalid-argument');
  });

  it('rejects fields that are not strings, which a regex would otherwise coerce', () => {
    expect(codeOf(() => validateRegistration(registration({ clazz: [101] })))).toBe('invalid-argument');
    expect(codeOf(() => validateRegistration(registration({ seatNumber: 5 })))).toBe('invalid-argument');
  });
});
