export enum Role {
  Admin = 999,
  Chair = 200,
  ViceChair = 150,
  Secretary = 100,
  ClassRep = 50,
  OtherDepartment = 25,
  Anonymous = 0,
}

/**
 * The roles an account can be given. `Anonymous` is what a signed-in account without
 * claims is treated as, never something that is assigned.
 */
export const ASSIGNABLE_ROLES: readonly Role[] = [
  Role.OtherDepartment,
  Role.ClassRep,
  Role.Secretary,
  Role.ViceChair,
  Role.Chair,
  Role.Admin,
];

/** An account as the admin functions create it. */
export interface User {
  uid?: string;
  name: string;
  email: string;
  role: number;
  schoolNumber: string;
  clazz: string;
  seatNumber: string;
}
