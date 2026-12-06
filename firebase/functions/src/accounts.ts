import { getAuth } from 'firebase-admin/auth';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { Role } from '../../../shared/models';
import { addUserWithRole, checkRole, editUserClaims } from './auth';
import { REGION } from './options';
import { deletableAccountUid, parseClaimsUpdate, parseNewAccount, parseNewAccounts } from './validation';

/** The most accounts Auth deletes in one request. */
const BULK_DELETE_BATCH = 1000;

export const addUser = onCall(REGION, async (request) => {
  const callerRank = await checkRole(request, Role.Chair);
  await addUserWithRole(parseNewAccount(request.data, callerRank));
  return { success: true };
});

export const bulkAddUser = onCall(REGION, async (request) => {
  const callerRank = await checkRole(request, Role.Chair);
  // Parsed in full before the first account is created: one bad row rejects the batch instead of leaving half of it behind.
  const users = parseNewAccounts(request.data, callerRank);
  await Promise.all(users.map((user) => addUserWithRole(user)));
  return { success: true };
});

export const bulkRemoveUser = onCall(REGION, async (request) => {
  await checkRole(request, Role.Chair);
  if (!Array.isArray(request.data?.users)) {
    throw new HttpsError('invalid-argument', 'A list of account IDs is required.');
  }
  // Every ID is checked before any account is touched, so the root account in the middle of a list
  // protects the rest of it.
  const users: string[] = [...new Set<string>(request.data.users.map(deletableAccountUid))];
  // The Admin SDK deletes up to 1000 accounts in one request, instead of one request per account.
  for (let start = 0; start < users.length; start += BULK_DELETE_BATCH) {
    const batch = users.slice(start, start + BULK_DELETE_BATCH);
    const result = await getAuth().deleteUsers(batch);
    if (result.failureCount > 0) {
      logger.error('bulkRemoveUser failed for some accounts', { errors: result.errors.map((e) => ({ index: e.index, message: e.error.message })) });
      throw new HttpsError('internal', `Could not delete ${result.failureCount} of ${batch.length} accounts.`);
    }
  }
  return { success: true };
});

export const deleteUser = onCall(REGION, async (request) => {
  await checkRole(request, Role.Chair);
  await getAuth().deleteUser(deletableAccountUid(request.data?.uid));
  return { success: true };
});

export const editUser = onCall(REGION, async (request) => {
  const callerRank = await checkRole(request, Role.Chair);
  const { uid, changes } = parseClaimsUpdate(request.data, callerRank);
  await editUserClaims(uid, changes);
  return { success: true };
});

export const getAllUsers = onCall(REGION, async (request) => {
  await checkRole(request, Role.Secretary); // They need this to export attendance
  const users = await getAuth().listUsers();
  return users.users.map((user) => {
    return {
      uid: user.uid,
      email: user.email,
      role: user.customClaims?.role,
      schoolNumber: user.customClaims?.schoolNumber,
      clazz: user.customClaims?.clazz,
      name: user.displayName,
      seatNumber: user.customClaims?.seatNumber,
    };
  });
});
