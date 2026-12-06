import { HttpsError } from 'firebase-functions/v2/https';
import { ROOT_USER_ID } from '../../../shared/constants';
import { ASSIGNABLE_ROLES, Role, User } from '../../../shared/models';
import type { EditableClaims } from './auth';

/*
 * Request validation for the account functions. Everything here is pure: it takes the raw `request.data`
 * and either returns a well-formed value or throws the `HttpsError` the caller should see, so none of it
 * needs Firebase to be tested.
 */

function asRecord(data: unknown, what = 'request'): Record<string, unknown> {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    throw new HttpsError('invalid-argument', `Invalid ${what}.`);
  }
  return data as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string') {
    throw new HttpsError('invalid-argument', `Invalid ${field}.`);
  }
  return value;
}

function requireNonEmptyString(value: unknown, field: string): string {
  const text = requireString(value, field);
  if (text.trim().length === 0) {
    throw new HttpsError('invalid-argument', `Invalid ${field}.`);
  }
  return text;
}

/** The role must be one that can be assigned, and no higher than the caller's own. */
export function parseRole(value: unknown, callerRank: number): Role {
  if (typeof value !== 'number' || !ASSIGNABLE_ROLES.includes(value)) {
    throw new HttpsError('invalid-argument', 'Invalid role.');
  }
  if (value > callerRank) {
    throw new HttpsError('permission-denied', `You cannot assign a role above your own (You:${callerRank}/Req:${value}).`);
  }
  return value;
}

/** A new account, as `addUser` and `bulkAddUser` receive it. Fields the form sends beyond these are ignored. */
export function parseNewAccount(data: unknown, callerRank: number): User {
  const input = asRecord(data, 'account');
  const email = requireNonEmptyString(input.email, 'email').trim();
  if (!email.includes('@')) {
    throw new HttpsError('invalid-argument', 'Invalid email.');
  }
  return {
    name: requireNonEmptyString(input.name, 'name'),
    email,
    // Officers and other departments have no class or school number, so these may be empty, but never missing.
    schoolNumber: requireString(input.schoolNumber, 'schoolNumber'),
    clazz: requireString(input.clazz, 'clazz'),
    seatNumber: requireString(input.seatNumber, 'seatNumber'),
    role: parseRole(input.role, callerRank),
  };
}

/** Every entry is checked before the first account is created, so one bad row rejects the whole batch. */
export function parseNewAccounts(data: unknown, callerRank: number): User[] {
  if (!Array.isArray(data)) {
    throw new HttpsError('invalid-argument', 'A list of accounts is required.');
  }
  return data.map((entry) => parseNewAccount(entry, callerRank));
}

/** What `editUser` may change: only the four claims the accounts page edits, nothing else the caller adds. */
export function parseClaimsUpdate(data: unknown, callerRank: number): { uid: string; changes: EditableClaims } {
  const input = asRecord(data);
  const uid = requireNonEmptyString(input.uid, 'uid');
  const claims = asRecord(input.claims, 'claims');
  const changes: EditableClaims = {};
  if (claims.role != null) {
    changes.role = parseRole(claims.role, callerRank);
  }
  for (const field of ['schoolNumber', 'clazz', 'seatNumber'] as const) {
    if (claims[field] != null) {
      changes[field] = requireString(claims[field], field);
    }
  }
  return { uid, changes };
}

export function deletableAccountUid(uid: unknown): string {
  if (typeof uid !== 'string' || !uid) {
    throw new HttpsError('invalid-argument', 'An account ID is required.');
  }
  if (uid === ROOT_USER_ID) {
    throw new HttpsError('permission-denied', 'The root account cannot be deleted.');
  }
  return uid;
}

/** The registration form's own rules (src/components/LoginDialog.vue), applied where nothing can skip them. */
const REGISTER_FIELD_RULES = {
  clazz: /^[1-3][0-2][0-9]$/,
  schoolNumber: /^[0-9]{8}$/,
  seatNumber: /^[1-9]?[0-9]$/,
};

// `register` needs no sign-in, so the register form's checks guard nothing on their own.
// These are the same rules, applied before any value reaches the account's custom claims.
export function validateRegistration(data: unknown): User {
  const user = (data ?? {}) as Partial<User>;
  for (const [field, rule] of Object.entries(REGISTER_FIELD_RULES) as [keyof typeof REGISTER_FIELD_RULES, RegExp][]) {
    const value = user[field];
    if (typeof value !== 'string' || !rule.test(value)) {
      throw new HttpsError('invalid-argument', `Invalid ${field}.`);
    }
  }
  // The form only requires the name to be non-empty.
  if (typeof user.name !== 'string' || user.name.length === 0) {
    throw new HttpsError('invalid-argument', 'Invalid name.');
  }
  return user as User;
}
