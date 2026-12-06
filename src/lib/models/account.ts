/**
 * An account as `getAllUsers` returns it. Everything but the identity comes from the account's custom
 * claims, so an account that has never been set up may be missing any of them.
 */
export interface Account {
  uid: string;
  name: string;
  email: string;
  role?: number | undefined;
  schoolNumber?: string;
  clazz?: string; // class, but to avoid internal keyword conflict
  seatNumber?: string;
}
