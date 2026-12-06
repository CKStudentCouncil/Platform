import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { FIREBASE_REGION } from '../../../shared/constants';
import { Role } from '../../../shared/models';
import { proposalContentForSigning } from '../../../shared/proposal-signing';
import { isProposalType } from '../../../shared/proposal-types';
import { attendeeIdentity, isDocumentId } from './attendee';

export const cosignProposal = onCall({ region: FIREBASE_REGION }, async (request) => {
  const { clazz, role, realName } = attendeeIdentity(request);
  const { type, ownerId, proposalId, displayedContent } = request.data ?? {};
  if (!isProposalType(type) || !isDocumentId(ownerId) || !isDocumentId(proposalId) || typeof displayedContent !== 'string') {
    throw new HttpsError('invalid-argument', '提案資料無效');
  }
  if (typeof realName !== 'string' || !realName.trim()) {
    throw new HttpsError('failed-precondition', '帳號缺少姓名，請聯絡管理員');
  }
  const titles: Partial<Record<Role, string>> = {
    [Role.ClassRep]: '班代',
    [Role.ViceChair]: '副議長',
    [Role.Chair]: '議長',
    [Role.Admin]: '議長',
  };
  const signer = { classNum: clazz, name: realName.trim(), jobTitle: titles[role as Role] ?? '' };
  const db = getFirestore();
  const ref = db.collection('proposal').doc(type).collection(ownerId).doc(proposalId);
  const endorsementRef = ref.collection('endorsements').doc('verified');
  const cosigners = await db.runTransaction(async (transaction) => {
    const [proposalSnapshot, endorsements] = await transaction.getAll(ref, endorsementRef);
    const proposal = proposalSnapshot.data();
    if (!proposal || proposalContentForSigning(proposal) !== displayedContent) {
      throw new HttpsError('failed-precondition', '提案已變更，請重新載入後再連署');
    }
    if (endorsements.exists && endorsements.get('displayedContent') !== displayedContent) {
      throw new HttpsError('failed-precondition', '提案已變更，請重新建立提案後再連署');
    }
    const previous = endorsements.get('signers') ?? [];
    if (previous.some((entry: { classNum: string }) => entry.classNum === clazz)) {
      throw new HttpsError('already-exists', '您已經連署過此提案');
    }
    const updated = [...previous, signer];
    transaction.set(endorsementRef, { displayedContent, signers: updated });
    transaction.update(ref, { lastEndorsedAt: FieldValue.serverTimestamp() });
    return updated;
  });
  return { cosigners };
});
