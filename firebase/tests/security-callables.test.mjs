import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import test from 'node:test';

for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  assert.match(process.env[name] ?? '', /^(127\.0\.0\.1|localhost):\d+$/, `${name} must point to a local emulator`);
}
const project = process.env.GCLOUD_PROJECT ?? 'demo-platform-rules';
assert.match(project, /^demo-/);
process.env.GCLOUD_PROJECT = project;
const requireFunctions = createRequire(new URL('../functions/package.json', import.meta.url));
const callables = requireFunctions('./lib/firebase/functions/src/index.js');
const { ROOT_USER_ID } = requireFunctions('./lib/shared/constants.js');
const { generateMeetingPasscode } = requireFunctions('./lib/shared/meeting-access.js');
const { proposalContentForSigning } = requireFunctions('./lib/shared/proposal-signing.js');
const { schoolEmailFromSchoolNumber } = requireFunctions('./lib/shared/utils.js');
const { migrateMeetings } = requireFunctions('./lib/firebase/functions/src/scripts/migrate-meeting-access.js');
const { initializeApp } = requireFunctions('firebase-admin/app');
const { getAuth } = requireFunctions('firebase-admin/auth');
const { getFirestore, Timestamp, Transaction } = requireFunctions('firebase-admin/firestore');
const db = getFirestore();

function attendee(data, clazz = '103') {
  return { auth: { uid: `representative-${clazz}`, token: { role: 50, clazz, realName: `Representative ${clazz}` } }, data };
}

test('server protects the root account before any bulk deletion and allows normal deletion', async () => {
  const auth = getAuth();
  const suffix = randomUUID();
  const chair = await auth.createUser({ uid: `chair-${suffix}` });
  const ordinary = await auth.createUser({ uid: `ordinary-${suffix}` });
  const root = await auth.createUser({ uid: ROOT_USER_ID });
  await auth.setCustomUserClaims(chair.uid, { role: 200 });
  const caller = { uid: chair.uid, token: {} };
  try {
    await assert.rejects(callables.deleteUser.run({ auth: caller, data: { uid: root.uid } }), { code: 'permission-denied' });
    await assert.rejects(callables.bulkRemoveUser.run({ auth: caller, data: { users: [ordinary.uid, root.uid] } }), { code: 'permission-denied' });
    assert.equal((await auth.getUser(ordinary.uid)).uid, ordinary.uid);
    assert.equal((await auth.getUser(root.uid)).uid, root.uid);
    await callables.deleteUser.run({ auth: caller, data: { uid: ordinary.uid } });
    await assert.rejects(auth.getUser(ordinary.uid), { code: 'auth/user-not-found' });
  } finally {
    await auth.deleteUsers([chair.uid, ordinary.uid, root.uid]);
  }
});

test('bulk deletion removes every listed account in one pass, tolerating repeats and accounts already gone', async () => {
  const auth = getAuth();
  const suffix = randomUUID();
  const chair = await auth.createUser({ uid: `bulk-chair-${suffix}` });
  await auth.setCustomUserClaims(chair.uid, { role: 200 });
  const doomed = await Promise.all([1, 2, 3].map((n) => auth.createUser({ uid: `bulk-${n}-${suffix}` })));
  const bystander = await auth.createUser({ uid: `bulk-bystander-${suffix}` });
  const ids = doomed.map((user) => user.uid);
  try {
    await assert.rejects(callables.bulkRemoveUser.run({ auth: { uid: chair.uid, token: {} }, data: { users: 'not a list' } }), { code: 'invalid-argument' });
    const request = { auth: { uid: chair.uid, token: {} }, data: { users: [...ids, ids[0], `bulk-missing-${suffix}`] } };
    assert.deepEqual(await callables.bulkRemoveUser.run(request), { success: true });
    for (const uid of ids) await assert.rejects(auth.getUser(uid), { code: 'auth/user-not-found' });
    assert.equal((await auth.getUser(bystander.uid)).uid, bystander.uid);
  } finally {
    await auth.deleteUsers([chair.uid, bystander.uid, ...ids]);
  }
});

test('check-in requires the current code and meeting state and records only the authenticated class', async () => {
  const meeting = db.collection('meetings').doc();
  const passcode = generateMeetingPasscode(true);
  await meeting.set({ accessVersion: 2, active: true, participants: [] });
  await db.collection('meetingCheckIns').doc(meeting.id).set({ passcode });
  await assert.rejects(callables.punchIn.run({ data: { passcode } }), { code: 'unauthenticated' });
  await assert.rejects(callables.punchIn.run(attendee({ passcode: generateMeetingPasscode(false) })), { code: 'not-found' });
  const request = attendee({ passcode, clazz: '104' });
  assert.deepEqual(await callables.punchIn.run(request), { meetingId: meeting.id });
  await callables.punchIn.run(request);
  assert.deepEqual((await meeting.get()).get('participants'), ['103']);
  await meeting.update({ active: false });
  await assert.rejects(callables.punchIn.run(attendee({ passcode }, '104')), { code: 'failed-precondition' });
});

test('scheduled absence writes keep details private and the meeting summary consistent', async () => {
  const meeting = db.collection('meetings').doc();
  await meeting.set({ accessVersion: 2, start: Timestamp.fromMillis(Date.now() + 60_000), absentClasses: [] });
  const ownAbsence = meeting.collection('scheduledAbsences').doc('103');
  await callables.setScheduledAbsence.run(attendee({ meetingId: meeting.id, reason: 'Private reason', clazz: '104' }));
  assert.equal((await ownAbsence.get()).get('reason'), 'Private reason');
  assert.deepEqual((await meeting.get()).get('absentClasses'), ['103']);
  assert.equal((await meeting.get()).get('absences'), undefined);
  await callables.setScheduledAbsence.run(attendee({ meetingId: meeting.id, reason: 'Updated' }));
  assert.equal((await ownAbsence.get()).get('reason'), 'Updated');
  await callables.setScheduledAbsence.run(attendee({ meetingId: meeting.id, reason: null }));
  assert.equal((await ownAbsence.get()).exists, false);
  assert.deepEqual((await meeting.get()).get('absentClasses'), []);
  await meeting.update({ start: Timestamp.fromMillis(Date.now() - 1000) });
  await assert.rejects(callables.setScheduledAbsence.run(attendee({ meetingId: meeting.id, reason: 'Late' })), { code: 'failed-precondition' });
});

// Firestore does not change a document's updateTime for a write that changes nothing, so a skipped
// write cannot be told from a repeated one by looking at the data. Count the calls instead.
async function meetingUpdatesDuring(meeting, action) {
  const original = Transaction.prototype.update;
  let updates = 0;
  Transaction.prototype.update = function update(ref, ...rest) {
    if (ref.path === meeting.path) updates++;
    return original.call(this, ref, ...rest);
  };
  try {
    await action();
  } finally {
    Transaction.prototype.update = original;
  }
  return updates;
}

test('repeating a check-in, or editing an absence reason, does not rewrite the meeting', async () => {
  const meeting = db.collection('meetings').doc();
  const passcode = generateMeetingPasscode(false);
  await meeting.set({ accessVersion: 2, active: true, participants: [], absentClasses: [], start: Timestamp.fromMillis(Date.now() + 60_000) });
  await db.collection('meetingCheckIns').doc(meeting.id).set({ passcode });

  assert.equal(await meetingUpdatesDuring(meeting, () => callables.punchIn.run(attendee({ passcode }))), 1);
  assert.equal(await meetingUpdatesDuring(meeting, () => callables.punchIn.run(attendee({ passcode }))), 0);
  assert.equal(await meetingUpdatesDuring(meeting, () => callables.punchIn.run(attendee({ passcode }, '104'))), 1);
  assert.deepEqual((await meeting.get()).get('participants').sort(), ['103', '104']);

  const absence = (reason) => callables.setScheduledAbsence.run(attendee({ meetingId: meeting.id, reason }));
  assert.equal(await meetingUpdatesDuring(meeting, () => absence('First')), 1);
  assert.equal(await meetingUpdatesDuring(meeting, () => absence('Second')), 0);
  assert.equal((await meeting.collection('scheduledAbsences').doc('103').get()).get('reason'), 'Second');
  assert.equal(await meetingUpdatesDuring(meeting, () => absence(null)), 1);
  assert.equal(await meetingUpdatesDuring(meeting, () => absence(null)), 0);
  assert.deepEqual((await meeting.get()).get('absentClasses'), []);
});

test('registration needs a running meeting with registration open, and checks the request before reading anything', async () => {
  const auth = getAuth();
  const schoolNumber = String(20000000 + Math.floor(Math.random() * 10000000));
  const data = { clazz: '103', schoolNumber, seatNumber: '7', name: 'Test Student' };
  const meeting = db.collection('meetings').doc();
  let created;
  try {
    await assert.rejects(callables.register.run({ data: { ...data, clazz: 'abc' } }), { code: 'invalid-argument' });
    await assert.rejects(callables.register.run({ data }), { code: 'permission-denied' });
    await meeting.set({ active: true, registration: false });
    await assert.rejects(callables.register.run({ data }), { code: 'permission-denied' });
    await meeting.update({ registration: true });
    assert.deepEqual(await callables.register.run({ data }), { success: true });
    created = await auth.getUserByEmail(schoolEmailFromSchoolNumber(schoolNumber));
    assert.equal(created.customClaims.role, 50);
    assert.equal(created.customClaims.clazz, '103');
    await meeting.update({ active: false });
    await assert.rejects(callables.register.run({ data }), { code: 'permission-denied' });
  } finally {
    await meeting.update({ active: false }).catch(() => {});
    if (created) await auth.deleteUser(created.uid);
  }
});

test('ballots require a live meeting and reject duplicates across all legacy choices', async () => {
  const meeting = db.collection('meetings').doc();
  const proposal = meeting.collection('proposals').doc('agenda');
  const vote = proposal.collection('votables').doc('vote');
  const request = { meetingId: meeting.id, proposalId: proposal.id, votableId: vote.id, choice: 'no / [second]' };
  await meeting.set({ active: true, activeProposal: proposal.id, participants: ['103', '104', '105'] });
  await proposal.set({ activeVotable: vote.id });
  await vote.set({ choices: ['yes', request.choice], results: { yes: ['103'] } });
  await assert.rejects(callables.castVote.run(attendee(request)), { code: 'already-exists' });
  await assert.rejects(callables.castVote.run(attendee(request, '106')), { code: 'permission-denied' });
  await callables.castVote.run(attendee(request, '104'));
  const current = await vote.get();
  assert.deepEqual(current.get('results'), { yes: ['103'], [request.choice]: ['104'] });
  assert.equal(current.get('voters.104'), request.choice);
  await meeting.update({ active: false });
  await assert.rejects(callables.castVote.run(attendee(request, '105')), { code: 'failed-precondition' });
  assert.deepEqual((await vote.get()).get('results'), current.get('results'));
});

test('endorsements use the authenticated identity, ignore legacy fields and bind to the displayed proposal', async () => {
  const ownerId = randomUUID();
  const proposal = db.collection('proposal').doc('law').collection(ownerId).doc('proposal');
  const initial = { title: 'Proposal', proposer: 'Author', content: 'Initial content', attachments: [] };
  await proposal.set({ ...initial, verifiedCosigners: [{ classNum: '999', name: 'Unverified' }] });
  const request = {
    type: 'law', ownerId, proposalId: proposal.id, name: 'Unverified', displayedContent: proposalContentForSigning(initial),
  };
  await proposal.update({ content: 'Revised content' });
  await assert.rejects(callables.cosignProposal.run(attendee(request)), { code: 'failed-precondition' });
  request.displayedContent = proposalContentForSigning({ ...initial, content: 'Revised content' });
  const expected = [{ classNum: '103', name: 'Representative 103', jobTitle: '班代' }];
  assert.deepEqual(await callables.cosignProposal.run(attendee(request)), { cosigners: expected });
  assert.deepEqual((await proposal.collection('endorsements').doc('verified').get()).get('signers'), expected);
  await assert.rejects(callables.cosignProposal.run(attendee(request)), { code: 'already-exists' });
});

// ── Account administration: shape validation, and no role above the caller's own ─────────────────────

function newAccount(suffix, overrides = {}) {
  return {
    name: 'Test Account',
    email: `account-${suffix}@example.test`,
    schoolNumber: '11200123',
    clazz: '103',
    seatNumber: '7',
    role: 50,
    ...overrides,
  };
}

const emailExists = (auth, email) => auth.getUserByEmail(email).then(() => true, () => false);

async function signedInWithRole(auth, uid, role) {
  await auth.createUser({ uid });
  await auth.setCustomUserClaims(uid, { role });
  return { uid, token: {} };
}

test('adding accounts needs a Chair, checks the shape, and never hands out a role above the caller’s own', async () => {
  const auth = getAuth();
  const suffix = randomUUID();
  const chair = await signedInWithRole(auth, `add-chair-${suffix}`, 200);
  const secretary = await signedInWithRole(auth, `add-secretary-${suffix}`, 100);
  const created = [];
  const email = (name) => {
    const address = `${name}-${suffix}@example.test`;
    created.push(address);
    return address;
  };
  try {
    await assert.rejects(callables.addUser.run({ data: newAccount(suffix) }), { code: 'unauthenticated' });
    await assert.rejects(callables.addUser.run({ auth: secretary, data: newAccount(suffix, { email: email('too-low') }) }), { code: 'permission-denied' });

    for (const [problem, data] of [
      ['no email', newAccount(suffix, { email: undefined })],
      ['an email without @', newAccount(suffix, { email: 'nobody' })],
      ['a blank name', newAccount(suffix, { name: ' ', email: email('blank') })],
      ['a class that is not a string', newAccount(suffix, { clazz: 103, email: email('class') })],
      ['a role that is no role', newAccount(suffix, { role: 7, email: email('no-role') })],
      ['a role that is not a number', newAccount(suffix, { role: 'Admin', email: email('string-role') })],
    ]) {
      await assert.rejects(callables.addUser.run({ auth: chair, data }), { code: 'invalid-argument' }, problem);
    }
    await assert.rejects(callables.addUser.run({ auth: chair, data: newAccount(suffix, { role: 999, email: email('admin') }) }), { code: 'permission-denied' });
    for (const address of created) assert.equal(await emailExists(auth, address), false, `${address} must not exist`);

    const own = email('own');
    assert.deepEqual(await callables.addUser.run({ auth: chair, data: newAccount(suffix, { role: 200, email: own }) }), { success: true });
    assert.equal((await auth.getUserByEmail(own)).customClaims.role, 200);

    // A field the form has no business sending, such as a uid, is not passed on.
    const withUid = email('with-uid');
    await callables.addUser.run({ auth: chair, data: { ...newAccount(suffix, { email: withUid }), uid: ROOT_USER_ID } });
    assert.notEqual((await auth.getUserByEmail(withUid)).uid, ROOT_USER_ID);
  } finally {
    const users = await Promise.all(created.map((address) => auth.getUserByEmail(address).catch(() => null)));
    await auth.deleteUsers([chair.uid, secretary.uid, ...users.filter(Boolean).map((user) => user.uid)]);
  }
});

test('the root account may hand out any role, including Admin', async () => {
  const auth = getAuth();
  const suffix = randomUUID();
  const root = await auth.createUser({ uid: ROOT_USER_ID });
  const address = `root-made-${suffix}@example.test`;
  try {
    await callables.addUser.run({ auth: { uid: root.uid, token: {} }, data: newAccount(suffix, { role: 999, email: address }) });
    assert.equal((await auth.getUserByEmail(address)).customClaims.role, 999);
  } finally {
    const made = await auth.getUserByEmail(address).catch(() => null);
    await auth.deleteUsers([root.uid, ...(made ? [made.uid] : [])]);
  }
});

test('a batch of accounts is rejected whole when any row is bad', async () => {
  const auth = getAuth();
  const suffix = randomUUID();
  const chair = await signedInWithRole(auth, `batch-chair-${suffix}`, 200);
  const good = `batch-good-${suffix}@example.test`;
  const goodAlso = `batch-good-also-${suffix}@example.test`;
  try {
    await assert.rejects(callables.bulkAddUser.run({ auth: chair, data: 'not a list' }), { code: 'invalid-argument' });
    await assert.rejects(
      callables.bulkAddUser.run({ auth: chair, data: [newAccount(suffix, { email: good }), newAccount(suffix, { email: 'nobody' })] }),
      { code: 'invalid-argument' },
    );
    await assert.rejects(
      callables.bulkAddUser.run({ auth: chair, data: [newAccount(suffix, { email: good }), newAccount(suffix, { email: goodAlso, role: 999 })] }),
      { code: 'permission-denied' },
    );
    assert.equal(await emailExists(auth, good), false);
    assert.equal(await emailExists(auth, goodAlso), false);

    assert.deepEqual(await callables.bulkAddUser.run({ auth: chair, data: [newAccount(suffix, { email: good }), newAccount(suffix, { email: goodAlso })] }), { success: true });
    assert.equal(await emailExists(auth, good), true);
    assert.equal(await emailExists(auth, goodAlso), true);
  } finally {
    const users = await Promise.all([good, goodAlso].map((address) => auth.getUserByEmail(address).catch(() => null)));
    await auth.deleteUsers([chair.uid, ...users.filter(Boolean).map((user) => user.uid)]);
  }
});

test('editing an account changes only the four claims the accounts page edits, within the caller’s own role', async () => {
  const auth = getAuth();
  const suffix = randomUUID();
  const chair = await signedInWithRole(auth, `edit-chair-${suffix}`, 200);
  const target = await auth.createUser({ uid: `edit-target-${suffix}` });
  await auth.setCustomUserClaims(target.uid, { role: 50, clazz: '103', seatNumber: '7', schoolNumber: '11200123', realName: 'Original Name' });
  const claimsOfTarget = async () => (await auth.getUser(target.uid)).customClaims;
  try {
    await assert.rejects(callables.editUser.run({ data: { uid: target.uid, claims: { role: 100 } } }), { code: 'unauthenticated' });
    for (const data of [undefined, { claims: {} }, { uid: ' ', claims: {} }, { uid: target.uid }, { uid: target.uid, claims: { role: 3 } }, { uid: target.uid, claims: { clazz: 103 } }]) {
      await assert.rejects(callables.editUser.run({ auth: chair, data }), { code: 'invalid-argument' });
    }
    await assert.rejects(callables.editUser.run({ auth: chair, data: { uid: target.uid, claims: { role: 999 } } }), { code: 'permission-denied' });
    assert.equal((await claimsOfTarget()).role, 50);

    assert.deepEqual(await callables.editUser.run({ auth: chair, data: { uid: target.uid, claims: { role: 100, clazz: '104', realName: 'Forged', admin: true } } }), { success: true });
    assert.deepEqual(await claimsOfTarget(), { role: 100, clazz: '104', seatNumber: '7', schoolNumber: '11200123', realName: 'Original Name' });
  } finally {
    await auth.deleteUsers([chair.uid, target.uid]);
  }
});

test('reading the account list needs a Secretary', async () => {
  const auth = getAuth();
  const suffix = randomUUID();
  const classRep = await signedInWithRole(auth, `list-rep-${suffix}`, 50);
  const secretary = await signedInWithRole(auth, `list-secretary-${suffix}`, 100);
  try {
    await assert.rejects(callables.getAllUsers.run({ data: {} }), { code: 'unauthenticated' });
    await assert.rejects(callables.getAllUsers.run({ auth: classRep, data: {} }), { code: 'permission-denied' });
    const users = await callables.getAllUsers.run({ auth: secretary, data: {} });
    const listed = users.find((user) => user.uid === secretary.uid);
    assert.equal(listed.role, 100);
    assert.deepEqual(Object.keys(listed).sort(), ['clazz', 'email', 'name', 'role', 'schoolNumber', 'seatNumber', 'uid']);
  } finally {
    await auth.deleteUsers([classRep.uid, secretary.uid]);
  }
});
test('legacy meeting migration preserves absence details and attendance and is safe to rerun', async () => {
  const migrationProject = 'demo-platform-migration';
  const migrationDb = getFirestore(initializeApp({ projectId: migrationProject }, 'meeting-migration-test'));
  const meeting = migrationDb.collection('meetings').doc();
  const scheduledAt = Timestamp.fromMillis(1700000000000);
  await meeting.set({ participants: ['101'], registration: true, punchInPasscode: 'regold', absences: { 103: { reason: 'Original', scheduledAt } } });
  assert.equal(await migrateMeetings(migrationDb), 1);
  const updated = (await meeting.get()).data();
  assert.deepEqual(updated, { accessVersion: 2, absentClasses: ['103'], participants: ['101'], registration: true });
  assert.deepEqual((await meeting.collection('scheduledAbsences').doc('103').get()).data(), { reason: 'Original', scheduledAt });
  const code = migrationDb.collection('meetingCheckIns').doc(meeting.id);
  const passcode = (await code.get()).get('passcode');
  assert.match(passcode, /^reg[0-9a-f]{12}$/);
  assert.equal(await migrateMeetings(migrationDb), 0);
  assert.equal((await code.get()).get('passcode'), passcode);
});
