import { initializeApp } from 'firebase-admin/app';
import { FieldValue, Timestamp, getFirestore } from 'firebase-admin/firestore';
import type { Firestore } from 'firebase-admin/firestore';
import { generateMeetingPasscode, MEETING_ACCESS_VERSION } from '../../../../shared/meeting-access';
import { isDocumentId } from '../attendee';

export async function migrateMeetings(db: Firestore): Promise<number> {
  const meetings = await db.collection('meetings').get();
  let migrated = 0;

  for (const { ref } of meetings.docs) {
    const changed = await db.runTransaction(async (transaction) => {
      const data = (await transaction.get(ref)).data();
      if (!data || (data.accessVersion === MEETING_ACCESS_VERSION && !Object.hasOwn(data, 'absences') && !Object.hasOwn(data, 'punchInPasscode'))) {
        return false;
      }
      const legacy = data.absences ?? {};
      if (typeof legacy !== 'object' || Array.isArray(legacy)) {
        throw new Error(`Invalid legacy absence data for meeting ${ref.id}`);
      }
      const absences = Object.entries(legacy);
      for (const [clazz, entry] of absences) {
        const absence = entry as { reason?: unknown; scheduledAt?: unknown } | null;
        if (!isDocumentId(clazz) || typeof absence?.reason !== 'string' || !(absence.scheduledAt instanceof Timestamp)) {
          throw new Error(`Invalid legacy absence record for meeting ${ref.id}`);
        }
        transaction.set(ref.collection('scheduledAbsences').doc(clazz), { reason: absence.reason, scheduledAt: absence.scheduledAt });
      }
      transaction.set(db.collection('meetingCheckIns').doc(ref.id), { passcode: generateMeetingPasscode(data.registration === true) });
      transaction.update(ref, {
        accessVersion: MEETING_ACCESS_VERSION,
        absentClasses: absences.map(([clazz]) => clazz),
        absences: FieldValue.delete(),
        punchInPasscode: FieldValue.delete(),
      });
      return true;
    });
    if (changed) migrated++;
  }
  return migrated;
}

if (require.main === module) {
  const projectId = process.argv[2];
  if (!projectId || process.argv.length !== 3) {
    console.error('Usage: node migrate-meeting-access.js PROJECT_ID');
    process.exitCode = 1;
  } else {
    const db = getFirestore(initializeApp({ projectId }));
    void migrateMeetings(db).then((count) => {
      console.log(`Migrated ${count} meeting(s) in ${projectId}.`);
    }).catch((error: unknown) => {
      console.error(error);
      process.exitCode = 1;
    });
  }
}
