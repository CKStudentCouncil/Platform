import { getAuth } from 'firebase-admin/auth';
import { logger } from 'firebase-functions';
import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { ROOT_USER_ID } from '../../../shared/constants';
import { Role, User } from '../../../shared/models';

/** Standing of the root account: it may assign any role. */
const ROOT_RANK = Number.POSITIVE_INFINITY;

/**
 * Requires the caller to hold `role` or better, and says how high they stand.
 *
 * The role is read from the account rather than from the request's token, so a demotion applies at once
 * instead of when the caller's token next refreshes.
 *
 * @returns the caller's role, to cap what they may hand out. The root account is unbounded.
 */
export async function checkRole(request: CallableRequest, role: Role): Promise<number> {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'You must be authenticated');
  }
  if (request.auth.uid == ROOT_USER_ID) {
    return ROOT_RANK;
  }
  const user = await getAuth().getUser(request.auth.uid);
  const userRole = user.customClaims?.role;
  if (typeof userRole !== 'number' || userRole < role.valueOf()) {
    throw new HttpsError('permission-denied', `You do not have the required role (You:${userRole}/Req:${role.valueOf()}) to perform this action`);
  }
  return userRole;
}

export async function addUserWithRole(user: User, overwriteExistingClaims = true) {
  const auth = getAuth();
  let result = null;
  try {
    result = await auth.getUserByEmail(user.email);
  } catch {
    // user not found
  }
  if (!result) {
    result = await auth.createUser({
      email: user.email,
      emailVerified: true,
      password: 'ck$c' + user.schoolNumber + '@' + user.clazz,
      displayName: user.name,
      disabled: false,
    });
  } else if (!overwriteExistingClaims && Object.keys(result.customClaims ?? {}).length > 0) {
    // The account is already set up (an officer, or a rep who has registered). A caller who
    // has not proved they own it must not rewrite its role or identity, so leave it as it is.
    logger.warn('addUserWithRole: account already has claims, left unchanged', { uid: result.uid });
    return result;
  }
  await auth.setCustomUserClaims(result.uid, {
    role: user.role,
    schoolNumber: user.schoolNumber,
    seatNumber: user.seatNumber,
    clazz: user.clazz,
    realName: user.name,
  });
  return result;
}

/** The claims an administrator may change on an existing account. */
export type EditableClaims = Partial<Pick<User, 'role' | 'schoolNumber' | 'clazz' | 'seatNumber'>>;

/** Merges `changes` into the account's existing claims; anything not named is kept as it is. */
export async function editUserClaims(uid: string, changes: EditableClaims) {
  const auth = getAuth();
  const claims = { ...(await auth.getUser(uid)).customClaims, ...changes };
  await auth.setCustomUserClaims(uid, claims);
}
