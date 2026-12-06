import { getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { Role } from '../../../shared/models';
import { schoolEmailFromSchoolNumber } from '../../../shared/utils';
import { addUserWithRole } from './auth';
import { REGION } from './options';
import { validateRegistration } from './validation';

// Anyone can call this without signing in, so it is capped: a flood of junk requests could otherwise
// scale it out without limit, each one creating work in Firestore and Auth.
export const register = onCall({ ...REGION, maxInstances: 10 }, async (request) => {
  // Checked first, so a malformed request is refused before it costs a Firestore read.
  const user = validateRegistration(request.data);
  // Whether any running meeting has registration open. One document is enough to say yes, and a
  // meeting without the field (or with it false) never matches, so only a match is ever read.
  const open = await getFirestore().collection('meetings').where('active', '==', true).where('registration', '==', true).limit(1).get();
  if (open.empty) {
    throw new HttpsError('permission-denied', 'Registration disabled.');
  }
  user.role = Role.ClassRep;
  // Register the school address of this number, never an email the caller picked.
  user.email = schoolEmailFromSchoolNumber(user.schoolNumber);
  // Anyone can call this, so it may only set up accounts that have no claims yet.
  await addUserWithRole(user, false);
  return { success: true };
});
