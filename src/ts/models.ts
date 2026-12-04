import { collection, doc, getDocs, orderBy, query, Timestamp, where } from 'firebase/firestore';
import { firestoreDefaultConverter, useCollection, useDocument, useFirestore } from 'vuefire';
import type { FirestoreDataConverter } from '@firebase/firestore';
import type { MaybeRefOrGetter, Ref } from 'vue';
import { computed, toValue } from 'vue';
import { getCurrentReign } from 'src/ts/utils.ts';
import { guardListener } from 'src/ts/firestore.ts';
import { MEETING_ACCESS_VERSION } from 'app/shared/meeting-access';

export enum Role {
  Admin = 999,
  Chair = 200,
  ViceChair = 150,
  Secretary = 100,
  OtherDepartment = 25,
  ClassRep = 50,
  Anonymous = 0,
}

export interface UserClaims {
  role: number;
  schoolNumber: string;
  clazz: string; // class, but to avoid internal keyword conflict
  seatNumber: string;
  name: string;
}

export interface User {
  uid: string;
  name: string;
  email: string;
  role?: number | undefined;
  schoolNumber?: string;
  clazz?: string; // class, but to avoid internal keyword conflict
  seatNumber?: string;
}

export interface Meeting {
  active: boolean;
  name: string;
  participants: string[];
  signOffPasscode?: string;
  activeProposal?: string | null;
  signedOff: string[];
  start: Date;
  stop?: Date;
  absentClasses: string[];
  accessVersion: number;
  reign: string; // 79-1
  registration?: boolean; // Whether to allow account registration
  exemptFromAttendance?: boolean; // Whether to exempt this meeting from attendance
  customAttendanceBar?: number | null;
}

export interface MeetingId extends Meeting {
  id: string;
}

export interface ScheduledAbsence {
  reason: string;
  scheduledAt: Timestamp;
}

export const meetingConverter: FirestoreDataConverter<MeetingId | null> = {
  toFirestore(data: any) {
    data.start = Timestamp.fromDate(data.start);
    if (data.stop) data.stop = Timestamp.fromDate(data.stop);
    return firestoreDefaultConverter.toFirestore(data);
  },
  fromFirestore(snapshot, options) {
    const data = firestoreDefaultConverter.fromFirestore(snapshot, options);
    if (!data) return null;
    data.start = new Date(data.start.toMillis());
    if (data.stop) data.stop = new Date(data.stop.toMillis());
    data.absentClasses ??= [];
    return data as unknown as MeetingId;
  },
};

export function rawMeetingCollection() {
  const db = useFirestore();
  return collection(db, 'meetings').withConverter(meetingConverter);
}

export function meetingCollectionOfReign(reign: Ref<string>) {
  const meetings = rawMeetingCollection();
  const meetingsQuery = computed(() => query(meetings, where('accessVersion', '==', MEETING_ACCESS_VERSION), where('reign', '==', reign.value), orderBy('start', 'desc')));
  return guardListener(useCollection(meetingsQuery), 'meetingCollectionOfReign');
}

export function rawMeetingsOfCurrentReignQuery() {
  return query(rawMeetingCollection(), where('accessVersion', '==', MEETING_ACCESS_VERSION), where('reign', '==', getCurrentReign()), orderBy('start', 'desc'));
}

export function meetingCollectionOfCurrentReign() {
  return guardListener(useCollection(rawMeetingsOfCurrentReignQuery()), 'meetingCollectionOfCurrentReign');
}

/**
 * Just the meeting that is in progress. For a page that only follows the running meeting this is one
 * document instead of every meeting of the reign. `accessVersion` is in the query so that it stays
 * within what `firestore.rules` lets roles below Secretary read.
 */
export function activeMeetingCollection() {
  const activeQuery = query(rawMeetingCollection(), where('accessVersion', '==', MEETING_ACCESS_VERSION), where('active', '==', true));
  return guardListener(useCollection(activeQuery), 'activeMeetingCollection');
}

/**
 * How long the one-time reads below are reused. The attendance pages are reports over past meetings,
 * but each used to hold a live listener on every meeting of the reign, so every tab switch re-read all
 * of them and every punch-in during a meeting was delivered to every open tab.
 */
const REPORT_CACHE_TTL_MS = 2 * 60 * 1000;

let reignMeetingsCache: { reign: string; at: number; meetings: Promise<MeetingId[]> } | null = null;
const scheduledAbsencesCache = new Map<string, { at: number; absences: Promise<Map<string, ScheduledAbsence>> }>();

/** Forget what the reports hold; call after changing a meeting, and on any sign-in or sign-out. */
export function invalidateMeetingReportCaches() {
  reignMeetingsCache = null;
  scheduledAbsencesCache.clear();
}

/**
 * The current reign's meetings, read once and shared between the pages that report on them.
 * Callers get their own array; the meetings in it are shared and must not be edited.
 *
 * @param options.fresh - read again regardless of age, and replace what is kept
 */
export async function getMeetingsOfCurrentReign({ fresh = false } = {}): Promise<MeetingId[]> {
  const reign = getCurrentReign();
  if (fresh || !reignMeetingsCache || reignMeetingsCache.reign !== reign || Date.now() - reignMeetingsCache.at >= REPORT_CACHE_TTL_MS) {
    const meetings = getDocs(rawMeetingsOfCurrentReignQuery()).then((snapshot) =>
      snapshot.docs.flatMap((entry) => {
        const meeting = entry.data();
        return meeting ? [meeting] : [];
      }),
    );
    const entry = { reign, at: Date.now(), meetings };
    reignMeetingsCache = entry;
    // A failed read must not be remembered, or every page would keep getting the same rejection.
    meetings.catch(() => {
      if (reignMeetingsCache === entry) reignMeetingsCache = null;
    });
  }
  return [...(await reignMeetingsCache.meetings)];
}

/** The scheduled absences of one meeting, by class: read once and kept like {@link getMeetingsOfCurrentReign}. */
export async function getScheduledAbsences(meetingId: string, { fresh = false } = {}): Promise<Map<string, ScheduledAbsence>> {
  const cached = scheduledAbsencesCache.get(meetingId);
  if (fresh || !cached || Date.now() - cached.at >= REPORT_CACHE_TTL_MS) {
    const absences = getDocs(collection(useFirestore(), 'meetings', meetingId, 'scheduledAbsences')).then(
      (snapshot) => new Map(snapshot.docs.map((entry): [string, ScheduledAbsence] => [entry.id, entry.data() as ScheduledAbsence])),
    );
    const entry = { at: Date.now(), absences };
    scheduledAbsencesCache.set(meetingId, entry);
    absences.catch(() => {
      if (scheduledAbsencesCache.get(meetingId) === entry) scheduledAbsencesCache.delete(meetingId);
    });
    return new Map(await absences);
  }
  return new Map(await cached.absences);
}

/**
 * @param id - which meeting to watch. Accepts a getter so a caller can hold the
 *   listener shut — by resolving to `null` — until it is allowed to read.
 *   `firestore.rules` grants `meetings/**` to `request.auth != null` and nothing
 *   else, so a page that opens this before Firebase Auth has restored the
 *   session is asking for a denial rather than racing one: Firestore does not
 *   retry a listener the rules rejected, it reports the error and gives up.
 */
export function getMeeting(id: MaybeRefOrGetter<string | null | undefined>) {
  const meetingRef = computed(() => {
    const meetingId = toValue(id);
    return meetingId ? doc(rawMeetingCollection(), meetingId) : null;
  });
  return guardListener(useDocument(meetingRef, { reset: true }), 'getMeeting');
}

export interface Proposal extends DocumentType {
  attachments: string[];
  proposer: string;
  activeVotable?: string | null;
  title: string;
  content: string;
  order: number;
  speakRequests: string[];
  /** Set by the host when it takes a class's vote back, so that class (and only it) reloads its vote. */
  voteRemoved?: { clazz: string; at: number } | null;
}

export interface ProposalId extends Proposal {
  id: string;
}

export function rawProposalCollection(meetingId: string) {
  const db = useFirestore();
  return collection(db, `meetings/${meetingId}/proposals`);
}

export function proposalCollection(meetingId: string) {
  return guardListener(useCollection(query(rawProposalCollection(meetingId), orderBy('order'))), 'proposalCollection');
}

export function getProposal(meetingId: string, proposalId: string) {
  return guardListener(useDocument(doc(rawProposalCollection(meetingId), proposalId)), 'getProposal');
}

export interface Votable extends DocumentType {
  choices: string[];
  question: string;
  order: number;
  type: VotableType;
  results: Record<string, string[]>;
  voters?: Record<string, string>; // class -> the choice it voted for
}

export class VotableType {
  static Absolute = new VotableType('Absolute', '絕對多數決');
  static AbsoluteTwoThirds = new VotableType('AbsoluteTwoThirds', '>=出席班代2/3');
  static Relative = new VotableType('Relative', '相對多數決');
  static VALUES = {
    Absolute: VotableType.Absolute,
    AbsoluteTwoThirds: VotableType.AbsoluteTwoThirds,
    Relative: VotableType.Relative,
  } as Record<string, VotableType>;

  constructor(
    public firebase: string,
    public translation: string,
  ) {}
}

export const votableConverter: FirestoreDataConverter<Votable | null> = {
  toFirestore(data: any) {
    data.type = data.type.firebase;
    return firestoreDefaultConverter.toFirestore(data);
  },
  fromFirestore(snapshot, options) {
    const data = firestoreDefaultConverter.fromFirestore(snapshot, options);
    if (!data) return null;
    if (data.type && typeof data.type === 'string' && data.type in VotableType.VALUES) data.type = VotableType.VALUES[data.type];
    else data.type = VotableType.Absolute;
    return data as unknown as Votable;
  },
};

export function rawVotableCollection(meetingId: string, proposalId: string) {
  const db = useFirestore();
  return collection(db, `meetings/${meetingId}/proposals/${proposalId}/votables`).withConverter(votableConverter);
}

export function votableCollection(meetingId: string, proposalId: string) {
  return guardListener(useCollection(query(rawVotableCollection(meetingId, proposalId), orderBy('order'))), 'votableCollection');
}

export function getVotable(meetingId: string, proposalId: string, votableId: string) {
  return guardListener(useDocument(doc(rawVotableCollection(meetingId, proposalId), votableId)), 'getVotable');
}
