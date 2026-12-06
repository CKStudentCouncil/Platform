import type { drive_v3 } from 'googleapis';
import * as Stream from 'stream';
import { logger } from 'firebase-functions';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { DRIVE_ROOT_FOLDER_ID, MAX_ATTACHMENT_BYTES } from '../../../shared/constants';
import { Role } from '../../../shared/models';
import { getCurrentReign } from '../../../shared/utils';
import { checkRole } from './auth';
import { escapeDriveQueryValue } from './drive-query';
import { REGION } from './options';

const DEFAULT_MIME_TYPE = 'application/octet-stream';
const FOLDER_MIME_TYPE = 'application/vnd.google-apps.folder';
const ATTACHMENT_OWNER_EMAIL = 'cksc77th@gmail.com';

// Every function in this codebase starts by loading its own module graph, and `googleapis` is by far the
// heaviest thing in it. Only uploadAttachment uses it, so it is loaded the first time an upload needs it.
let driveClient: Promise<drive_v3.Drive> | undefined;
function getDriveAPI(): Promise<drive_v3.Drive> {
  driveClient ??= import('googleapis')
    .then(({ google }) => {
      const auth = new google.auth.GoogleAuth({ keyFile: 'src/credential.json', scopes: ['https://www.googleapis.com/auth/drive.file'] });
      return google.drive({ version: 'v3', auth }) as drive_v3.Drive;
    })
    .catch((e: unknown) => {
      // Not remembered: the next upload should try again rather than fail the same way forever.
      driveClient = undefined;
      throw e;
    });
  return driveClient;
}

// Looking the folder up is a Drive call per upload for an answer that changes once a term. It is kept for
// a few minutes per instance (short, so a folder someone deletes or moves is not uploaded into for long).
const REIGN_FOLDER_TTL_MS = 10 * 60 * 1000;
const reignFolders = new Map<string, { id: string; at: number }>();

async function getOrCreateReignFolder(drive: drive_v3.Drive, reign: string) {
  const known = reignFolders.get(reign);
  if (known && Date.now() - known.at < REIGN_FOLDER_TTL_MS) {
    return known.id;
  }
  const folderQuery = await drive.files.list({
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
    reignFolders.set(reign, { id: existing, at: Date.now() });
    return existing;
  }
  const created = await drive.files.create({
    requestBody: {
      name: reign,
      mimeType: FOLDER_MIME_TYPE,
      parents: [DRIVE_ROOT_FOLDER_ID],
    },
    fields: 'id',
  });
  if (!created.data.id) {
    return DRIVE_ROOT_FOLDER_ID;
  }
  reignFolders.set(reign, { id: created.data.id, at: Date.now() });
  return created.data.id;
}

export const uploadAttachment = onCall({ ...REGION, memory: '512MiB' as const, timeoutSeconds: 120 }, async (request) => {
  await checkRole(request, Role.OtherDepartment);
  const data = request.data ?? {};
  const { name, content } = data;
  const mimeType: string = typeof data.mimeType === 'string' && data.mimeType ? data.mimeType : DEFAULT_MIME_TYPE;

  if (typeof name !== 'string' || name.trim().length === 0) {
    throw new HttpsError('invalid-argument', 'A file name is required.');
  }
  if (typeof content !== 'string' || content.length === 0) {
    throw new HttpsError('invalid-argument', `The contents of "${name}" are missing or could not be read.`);
  }

  const body = Buffer.from(content, 'base64');
  if (body.length === 0) {
    throw new HttpsError('invalid-argument', `The contents of "${name}" are empty.`);
  }
  if (body.length > MAX_ATTACHMENT_BYTES) {
    throw new HttpsError(
      'invalid-argument',
      `"${name}" is ${Math.round(body.length / 1024 / 1024)} MB, over the ${Math.floor(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB limit.`,
    );
  }

  try {
    const drive = await getDriveAPI();
    const folder = await getOrCreateReignFolder(drive, getCurrentReign());
    const file = await drive.files.create({
      requestBody: {
        name,
        mimeType,
        parents: [folder],
      },
      media: {
        mimeType,
        body: Stream.Readable.from(body),
      },
      fields: 'id,webViewLink,permissions(type,role,emailAddress)',
    });
    const fileId = file.data.id;
    if (!fileId) {
      throw new Error('Drive accepted the upload but returned no file id');
    }
    // A file inherits the sharing of the folder it is created in. Whatever Drive says the new file
    // already has is not asked for again; anything it does not list (or does not report at all) is
    // granted exactly as before, so nothing depends on how the folder happens to be shared.
    const granted = file.data.permissions ?? [];
    const alreadyPublic = granted.some((p) => p.type === 'anyone' && p.role === 'reader');
    const alreadyShared = granted.some(
      (p) => p.type === 'user' && p.emailAddress?.toLowerCase() === ATTACHMENT_OWNER_EMAIL && ['writer', 'fileOrganizer', 'organizer', 'owner'].includes(p.role ?? ''),
    );
    // Independent of each other, so they run together instead of one after the other.
    await Promise.all([
      alreadyPublic
        ? undefined
        : drive.permissions.create({
            fileId,
            requestBody: {
              role: 'reader',
              type: 'anyone',
            },
          }),
      alreadyShared
        ? undefined
        : drive.permissions.create({
            fileId,
            requestBody: {
              role: 'writer',
              type: 'user',
              emailAddress: ATTACHMENT_OWNER_EMAIL,
            },
          }),
    ]);
    return { success: true, url: file.data.webViewLink };
  } catch (e) {
    // Anything thrown past this point reaches the browser as an opaque "INTERNAL",
    // so record what actually failed and hand the caller something it can display.
    logger.error('uploadAttachment failed', { name, mimeType, bytes: body.length, error: e });
    throw new HttpsError('internal', `Google Drive rejected the upload: ${(e as Error).message}`);
  }
});
