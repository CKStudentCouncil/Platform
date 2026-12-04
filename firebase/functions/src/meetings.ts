import { FieldPath, FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { FIREBASE_REGION } from '../../../shared/constants';
import { MEETING_ACCESS_VERSION } from '../../../shared/meeting-access';
import { attendeeIdentity, isDocumentId } from './attendee';

export const punchIn = onCall({ region: FIREBASE_REGION }, async (request) => {
  const { clazz } = attendeeIdentity(request);
  const passcode = request.data?.passcode;
  if (typeof passcode !== 'string' || !/^(reg)?[0-9a-f]{12}$/.test(passcode)) {
    throw new HttpsError('invalid-argument', '簽到碼錯誤');
  }
  const db = getFirestore();
  const matches = await db.collection('meetingCheckIns').where('passcode', '==', passcode).limit(2).get();
  if (matches.size !== 1) {
    throw new HttpsError('not-found', '簽到碼錯誤');
  }
  const checkInRef = matches.docs[0].ref;
  const meetingRef = db.collection('meetings').doc(checkInRef.id);
  await db.runTransaction(async (transaction) => {
    const [meeting, checkIn] = await transaction.getAll(meetingRef, checkInRef);
    if (meeting.get('accessVersion') !== MEETING_ACCESS_VERSION || checkIn.get('passcode') !== passcode) {
      throw new HttpsError('not-found', '簽到碼錯誤');
    }
    if (meeting.get('active') !== true) {
      throw new HttpsError('failed-precondition', '此會議未開放簽到');
    }
    // Scanning the code again (a reload, a back button, a second phone) used to rewrite the meeting with
    // nothing changed. That write is still billed, and the meeting is watched by every host screen.
    const participants = meeting.get('participants');
    if (!Array.isArray(participants) || !participants.includes(clazz)) {
      transaction.update(meetingRef, { participants: FieldValue.arrayUnion(clazz) });
    }
  });
  return { meetingId: meetingRef.id };
});

export const setScheduledAbsence = onCall({ region: FIREBASE_REGION }, async (request) => {
  const { clazz } = attendeeIdentity(request);
  const { meetingId, reason } = request.data ?? {};
  if (!isDocumentId(meetingId) || (reason !== null && (typeof reason !== 'string' || !reason.trim()))) {
    throw new HttpsError('invalid-argument', '請填寫請假原因');
  }
  const db = getFirestore();
  const meetingRef = db.collection('meetings').doc(meetingId);
  const absenceRef = meetingRef.collection('scheduledAbsences').doc(clazz);
  await db.runTransaction(async (transaction) => {
    const meeting = await transaction.get(meetingRef);
    const start = meeting.get('start');
    const now = Timestamp.now();
    if (meeting.get('accessVersion') !== MEETING_ACCESS_VERSION || !(start instanceof Timestamp) || now.toMillis() >= start.toMillis()) {
      throw new HttpsError('failed-precondition', '此會議目前無法請假');
    }
    // Editing the reason of an absence already on record changes only its own document; the meeting's
    // summary list is touched only when this class actually joins or leaves it.
    const absentClasses = meeting.get('absentClasses');
    const listed = Array.isArray(absentClasses) && absentClasses.includes(clazz);
    if (reason === null) {
      transaction.delete(absenceRef);
      if (listed) transaction.update(meetingRef, { absentClasses: FieldValue.arrayRemove(clazz) });
    } else {
      transaction.set(absenceRef, { reason, scheduledAt: now });
      if (!listed) transaction.update(meetingRef, { absentClasses: FieldValue.arrayUnion(clazz) });
    }
  });
  return { success: true };
});

export const castVote = onCall({ region: FIREBASE_REGION }, async (request) => {
  const { clazz } = attendeeIdentity(request);
  const { meetingId, proposalId, votableId, choice } = request.data ?? {};
  if (!isDocumentId(meetingId) || !isDocumentId(proposalId) || !isDocumentId(votableId) || typeof choice !== 'string' || !choice) {
    throw new HttpsError('invalid-argument', '投票選項無效');
  }
  const db = getFirestore();
  const meetingRef = db.collection('meetings').doc(meetingId);
  const proposalRef = meetingRef.collection('proposals').doc(proposalId);
  const voteRef = proposalRef.collection('votables').doc(votableId);
  await db.runTransaction(async (transaction) => {
    const [meeting, proposal, vote] = await transaction.getAll(meetingRef, proposalRef, voteRef);
    if (meeting.get('active') !== true || meeting.get('activeProposal') !== proposalId || proposal.get('activeVotable') !== votableId || !vote.exists) {
      throw new HttpsError('failed-precondition', '此投票已結束');
    }
    const participants = meeting.get('participants');
    if (!Array.isArray(participants) || !participants.includes(clazz)) {
      throw new HttpsError('permission-denied', '貴班尚未簽到');
    }
    const choices = vote.get('choices');
    if (!Array.isArray(choices) || !choices.includes(choice)) {
      throw new HttpsError('invalid-argument', '投票選項無效');
    }
    const results = vote.get('results') ?? {};
    const voters = vote.get('voters') ?? {};
    if (Object.hasOwn(voters, clazz) || Object.values(results).some((classes) => Array.isArray(classes) && classes.includes(clazz))) {
      throw new HttpsError('already-exists', '貴班已投過票，無法更改');
    }
    transaction.update(voteRef, new FieldPath('results', choice), FieldValue.arrayUnion(clazz), new FieldPath('voters', clazz), choice);
  });
  return { success: true };
});
