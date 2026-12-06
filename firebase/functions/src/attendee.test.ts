import type { CallableRequest } from 'firebase-functions/v2/https';
import { describe, expect, it } from 'vitest';
import { Role } from '../../../shared/models';
import { attendeeIdentity, isDocumentId } from './attendee';

const requestWith = (token?: Record<string, unknown>) => ({ auth: token ? { uid: 'u1', token } : undefined }) as unknown as CallableRequest;

describe('isDocumentId', () => {
  it.each(['101', 'abc_def', '79-1 第一次', 'a.b'])('accepts %s', (value) => {
    expect(isDocumentId(value)).toBe(true);
  });

  it.each([
    ['empty', ''],
    ['a dot', '.'],
    ['two dots', '..'],
    ['a path', 'a/b'],
    ['a leading slash', '/etc'],
    ['a number', 101],
    ['null', null],
    ['undefined', undefined],
    ['an array', ['101']],
  ])('rejects %s', (_label, value) => {
    expect(isDocumentId(value)).toBe(false);
  });
});

describe('attendeeIdentity', () => {
  it('needs a signed-in caller', () => {
    expect(() => attendeeIdentity(requestWith())).toThrowError(expect.objectContaining({ code: 'unauthenticated' }));
  });

  it('returns the role, class and name of a class representative', () => {
    expect(attendeeIdentity(requestWith({ role: Role.ClassRep, clazz: '101', realName: '王小明' }))).toEqual({
      role: Role.ClassRep,
      clazz: '101',
      realName: '王小明',
    });
  });

  it('accepts anyone above class representative', () => {
    expect(attendeeIdentity(requestWith({ role: Role.Chair, clazz: '201' })).role).toBe(Role.Chair);
  });

  it.each([
    ['a role below class representative', { role: Role.OtherDepartment, clazz: '101' }],
    ['no role', { clazz: '101' }],
    ['a role that is not a number', { role: '50', clazz: '101' }],
    ['no class', { role: Role.ClassRep }],
    ['a class that is not a document ID', { role: Role.ClassRep, clazz: 'a/b' }],
  ])('refuses %s', (_label, token) => {
    expect(() => attendeeIdentity(requestWith(token))).toThrowError(expect.objectContaining({ code: 'permission-denied' }));
  });
});
