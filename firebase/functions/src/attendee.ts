import { CallableRequest, HttpsError } from 'firebase-functions/v2/https';
import { Role } from '../../../shared/models';

export function attendeeIdentity(request: CallableRequest) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', '請先登入');
  }
  const { role, clazz, realName } = request.auth.token;
  if (typeof role !== 'number' || role < Role.ClassRep || !isDocumentId(clazz)) {
    throw new HttpsError('permission-denied', '此動作需要班代以上身分及班級資料');
  }
  return { role, clazz, realName };
}

export function isDocumentId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value !== '.' && value !== '..' && !value.includes('/');
}
