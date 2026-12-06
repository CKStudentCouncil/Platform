import type { CallableRequest } from 'firebase-functions/v2/https';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({
  getUser: vi.fn(),
  getUserByEmail: vi.fn(),
  createUser: vi.fn(),
  setCustomUserClaims: vi.fn(),
}));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => auth }));
vi.mock('firebase-functions', () => ({ logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn() } }));

import { ROOT_USER_ID } from '../../../shared/constants';
import { Role, type User } from '../../../shared/models';
import { addUserWithRole, checkRole, editUserClaims } from './auth';

const requestFor = (uid?: string) => ({ auth: uid ? { uid, token: {} } : undefined }) as unknown as CallableRequest;

beforeEach(() => {
  vi.resetAllMocks();
});

describe('checkRole', () => {
  it('refuses a caller who is not signed in', async () => {
    await expect(checkRole(requestFor(), Role.Chair)).rejects.toMatchObject({ code: 'unauthenticated' });
  });

  it('lets the root account through, unbounded, without reading its claims', async () => {
    expect(await checkRole(requestFor(ROOT_USER_ID), Role.Admin)).toBe(Number.POSITIVE_INFINITY);
    expect(auth.getUser).not.toHaveBeenCalled();
  });

  it('returns the caller’s role when it is enough', async () => {
    auth.getUser.mockResolvedValue({ customClaims: { role: Role.Chair } });
    expect(await checkRole(requestFor('u1'), Role.Secretary)).toBe(Role.Chair);
    expect(await checkRole(requestFor('u1'), Role.Chair)).toBe(Role.Chair);
  });

  it('reads the role from the account, not from the token, so a demotion applies at once', async () => {
    auth.getUser.mockResolvedValue({ customClaims: { role: Role.ClassRep } });
    await expect(checkRole({ auth: { uid: 'u1', token: { role: Role.Admin } } } as unknown as CallableRequest, Role.Chair)).rejects.toMatchObject({
      code: 'permission-denied',
    });
    expect(auth.getUser).toHaveBeenCalledWith('u1');
  });

  it.each([
    ['a role below the one required', { role: Role.Secretary }],
    ['no role', {}],
    ['no claims at all', undefined],
    ['a role that is not a number', { role: '999' }],
  ])('refuses a caller with %s', async (_label, customClaims) => {
    auth.getUser.mockResolvedValue({ customClaims });
    await expect(checkRole(requestFor('u1'), Role.Chair)).rejects.toMatchObject({ code: 'permission-denied' });
  });
});

describe('addUserWithRole', () => {
  const user: User = {
    name: '王小明',
    email: 'ck11200123@gl.ck.tp.edu.tw',
    role: Role.ClassRep,
    schoolNumber: '11200123',
    clazz: '101',
    seatNumber: '5',
  };
  const claims = { role: Role.ClassRep, schoolNumber: '11200123', seatNumber: '5', clazz: '101', realName: '王小明' };

  it('creates the account when there is none, and gives it its claims', async () => {
    auth.getUserByEmail.mockRejectedValue(new Error('auth/user-not-found'));
    auth.createUser.mockResolvedValue({ uid: 'new' });
    await addUserWithRole(user);
    expect(auth.createUser).toHaveBeenCalledWith(
      expect.objectContaining({ email: user.email, displayName: '王小明', emailVerified: true, disabled: false }),
    );
    expect(auth.setCustomUserClaims).toHaveBeenCalledWith('new', claims);
  });

  it('overwrites the claims of an account that exists, by default', async () => {
    auth.getUserByEmail.mockResolvedValue({ uid: 'old', customClaims: { role: Role.Chair } });
    await addUserWithRole(user);
    expect(auth.createUser).not.toHaveBeenCalled();
    expect(auth.setCustomUserClaims).toHaveBeenCalledWith('old', claims);
  });

  it('leaves an account that already has claims alone when the caller has not proved it is theirs', async () => {
    const existing = { uid: 'old', customClaims: { role: Role.Chair } };
    auth.getUserByEmail.mockResolvedValue(existing);
    expect(await addUserWithRole(user, false)).toBe(existing);
    expect(auth.setCustomUserClaims).not.toHaveBeenCalled();
  });

  it('still sets up an account that exists but has no claims yet', async () => {
    auth.getUserByEmail.mockResolvedValue({ uid: 'old', customClaims: {} });
    await addUserWithRole(user, false);
    expect(auth.setCustomUserClaims).toHaveBeenCalledWith('old', claims);
  });
});

describe('editUserClaims', () => {
  it('changes only what it is given and keeps every other claim', async () => {
    auth.getUser.mockResolvedValue({ customClaims: { role: Role.ClassRep, clazz: '101', seatNumber: '5', realName: '王小明' } });
    await editUserClaims('u1', { clazz: '102', role: Role.Secretary });
    expect(auth.setCustomUserClaims).toHaveBeenCalledWith('u1', { role: Role.Secretary, clazz: '102', seatNumber: '5', realName: '王小明' });
  });

  it('copes with an account that has no claims yet', async () => {
    auth.getUser.mockResolvedValue({});
    await editUserClaims('u1', { clazz: '101' });
    expect(auth.setCustomUserClaims).toHaveBeenCalledWith('u1', { clazz: '101' });
  });
});
