/**
 * Import function triggers from their respective submodules:
 *
 * import {onCall} from "firebase-functions/v2/https";
 * import {onDocumentWritten} from "firebase-functions/v2/firestore";
 *
 * See a full list of supported triggers at https://firebase.google.com/docs/functions
 */

// @formatter:off
import * as admin from 'firebase-admin';
admin.initializeApp(); // This is required to run before everything else
import { addUserWithRole, checkRole, editUserClaims } from './auth';
import { DRIVE_ROOT_FOLDER_ID, MAX_ATTACHMENT_BYTES, ROOT_USER_ID } from '../../../shared/constants';
import { getCurrentReign, schoolEmailFromSchoolNumber } from '../../../shared/utils';
import { onCall } from 'firebase-functions/v2/https';
import { drive_v3, google } from 'googleapis';
import * as Stream from 'stream';
import { getFirestore } from 'firebase-admin/firestore';
import { https, logger } from 'firebase-functions';
import { Role, User } from '../../../shared/models';
// @formatter:on

// const db = admin.firestore();
const globalFunctionOptions = { region: 'asia-east1' };
const auth = new google.auth.GoogleAuth({ keyFile: 'src/credential.json', scopes: ['https://www.googleapis.com/auth/drive.file'] });
const driveAPI = google.drive({ version: 'v3', auth }) as drive_v3.Drive;
const db = getFirestore();

export const addUser = onCall(globalFunctionOptions, async (request) => {
  await checkRole(request, Role.Chair);
  const user = request.data as User;
  await addUserWithRole(user);
  return { success: true };
});

export const bulkAddUser = onCall(globalFunctionOptions, async (request) => {
  await checkRole(request, Role.Chair);
  const users = request.data as User[];
  const tasks = [];
  for (const user of users) {
    tasks.push(addUserWithRole(user));
  }
  await Promise.all(tasks);
  return { success: true };
});

function deletableAccountUid(uid: unknown): string {
  if (typeof uid !== 'string' || !uid) {
    throw new https.HttpsError('invalid-argument', 'An account ID is required.');
  }
  if (uid === ROOT_USER_ID) {
    throw new https.HttpsError('permission-denied', 'The root account cannot be deleted.');
  }
  return uid;
}

export const bulkRemoveUser = onCall(globalFunctionOptions, async (request) => {
  await checkRole(request, Role.Chair);
  if (!Array.isArray(request.data?.users)) {
    throw new https.HttpsError('invalid-argument', 'A list of account IDs is required.');
  }
  const users = request.data.users.map(deletableAccountUid);
  await Promise.all(users.map((uid: string) => admin.auth().deleteUser(uid)));
  return { success: true };
});

export const deleteUser = onCall(globalFunctionOptions, async (request) => {
  await checkRole(request, Role.Chair);
  await admin.auth().deleteUser(deletableAccountUid(request.data?.uid));
  return { success: true };
});

export { castVote, punchIn, setScheduledAbsence } from './meetings';
export { cosignProposal } from './proposals';

export const editUser = onCall(globalFunctionOptions, async (request) => {
  await checkRole(request, Role.Chair);
  await editUserClaims(request.data.uid, request.data.claims);
  return { success: true };
});

export const getAllUsers = onCall(globalFunctionOptions, async (request) => {
  await checkRole(request, Role.Secretary); // They need this to export attendance
  const users = await admin.auth().listUsers();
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

// `register` needs no sign-in, so the register form's checks (src/components/LoginDialog.vue) guard nothing on their own.
// These are the same rules, applied before any value reaches the account's custom claims.
const REGISTER_FIELD_RULES = {
  clazz: /^[1-3][0-2][0-9]$/,
  schoolNumber: /^[0-9]{8}$/,
  seatNumber: /^[1-9]?[0-9]$/,
};

function validateRegistration(data: unknown): User {
  const user = (data ?? {}) as Partial<User>;
  for (const [field, rule] of Object.entries(REGISTER_FIELD_RULES) as [keyof typeof REGISTER_FIELD_RULES, RegExp][]) {
    const value = user[field];
    if (typeof value !== 'string' || !rule.test(value)) {
      throw new https.HttpsError('invalid-argument', `Invalid ${field}.`);
    }
  }
  // The form only requires the name to be non-empty.
  if (typeof user.name !== 'string' || user.name.length === 0) {
    throw new https.HttpsError('invalid-argument', 'Invalid name.');
  }
  return user as User;
}

// Anyone can call this without signing in, so it is capped: a flood of junk requests could otherwise
// scale it out without limit, each one creating work in Firestore and Auth.
export const register = onCall({ ...globalFunctionOptions, maxInstances: 10 }, async (request) => {
  // Checked first, so a malformed request is refused before it costs a Firestore read.
  const user = validateRegistration(request.data);
  // Whether any running meeting has registration open. One document is enough to say yes, and a
  // meeting without the field (or with it false) never matches, so only a match is ever read.
  const open = await db.collection('meetings').where('active', '==', true).where('registration', '==', true).limit(1).get();
  if (open.empty) {
    throw new https.HttpsError('permission-denied', 'Registration disabled.');
  }
  user.role = Role.ClassRep;
  // Register the school address of this number, never an email the caller picked.
  user.email = schoolEmailFromSchoolNumber(user.schoolNumber);
  // Anyone can call this, so it may only set up accounts that have no claims yet.
  await addUserWithRole(user, false);
  return { success: true };
});

const DEFAULT_MIME_TYPE = 'application/octet-stream';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
const ATTACHMENT_OWNER_EMAIL = 'cksc77th@gmail.com';

// Drive's query language only escapes backslashes and single quotes inside a string literal.
function escapeDriveQueryValue(value: string) {
  return value.replace(/[\\']/g, (match) => `\\${match}`);
}

async function getOrCreateReignFolder(reign: string) {
  const folderQuery = await driveAPI.files.list({
    q: [
      `mimeType = '${FOLDER_MIME_TYPE}'`,
      `name = '${escapeDriveQueryValue(reign)}'`,
      `'${DRIVE_ROOT_FOLDER_ID}' in parents`,
      'trashed = false',
    ].join(' and '),
    fields: 'files(id)',
    pageSize: 1,
  });
  const existing = folderQuery.data.files?.[0]?.id;
  if (existing) {
    return existing;
  }
  const created = await driveAPI.files.create({
    requestBody: {
      name: reign,
      mimeType: FOLDER_MIME_TYPE,
      parents: [DRIVE_ROOT_FOLDER_ID],
    },
    fields: 'id',
  });
  return created.data.id ?? DRIVE_ROOT_FOLDER_ID;
}

export const uploadAttachment = onCall({ ...globalFunctionOptions, memory: '512MiB' as const, timeoutSeconds: 120 }, async (request) => {
  await checkRole(request, Role.OtherDepartment);
  const data = request.data ?? {};
  const { name, content } = data;
  // Older bundles send `mimetype`; accept both spellings so they keep working after this deploy.
  const mimeType: string = data.mimeType || data.mimetype || DEFAULT_MIME_TYPE;

  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new https.HttpsError('invalid-argument', 'A file name is required.');
  }
  if (typeof content !== 'string' || content.length === 0) {
    throw new https.HttpsError('invalid-argument', `The contents of "${name}" are missing or could not be read.`);
  }

  const body = Buffer.from(content, 'base64');
  if (body.length === 0) {
    throw new https.HttpsError('invalid-argument', `The contents of "${name}" are empty.`);
  }
  if (body.length > MAX_ATTACHMENT_BYTES) {
    throw new https.HttpsError(
      'invalid-argument',
      `"${name}" is ${Math.round(body.length / 1024 / 1024)} MB, over the ${Math.floor(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB limit.`,
    );
  }

  try {
    const folder = await getOrCreateReignFolder(getCurrentReign());
    const file = await driveAPI.files.create({
      requestBody: {
        name,
        mimeType,
        parents: [folder],
      },
      media: {
        mimeType,
        body: Stream.Readable.from(body),
      },
      fields: 'id,webViewLink',
    });
    const fileId = file.data.id;
    if (!fileId) {
      throw new Error('Drive accepted the upload but returned no file id');
    }
    await driveAPI.permissions.create({
      fileId,
      requestBody: {
        role: 'reader',
        type: 'anyone',
      },
    });
    await driveAPI.permissions.create({
      fileId,
      requestBody: {
        role: 'writer',
        type: 'user',
        emailAddress: ATTACHMENT_OWNER_EMAIL,
      },
    });
    return { success: true, url: file.data.webViewLink };
  } catch (e) {
    // Anything thrown past this point reaches the browser as an opaque "INTERNAL",
    // so record what actually failed and hand the caller something it can display.
    logger.error('uploadAttachment failed', { name, mimeType, bytes: body.length, error: e });
    throw new https.HttpsError('internal', `Google Drive rejected the upload: ${(e as Error).message}`);
  }
});
