import { describe, expect, it } from 'vitest';
import { ASSIGNABLE_ROLES, Role } from './models';

describe('ASSIGNABLE_ROLES', () => {
  it('never offers Anonymous, which only marks a signed-in account without claims', () => {
    expect(ASSIGNABLE_ROLES).not.toContain(Role.Anonymous);
  });

  it('lists every other role exactly once', () => {
    const everyRole = Object.values(Role).filter((value): value is Role => typeof value === 'number' && value !== Role.Anonymous);
    expect([...ASSIGNABLE_ROLES].sort((a, b) => a - b)).toEqual(everyRole.sort((a, b) => a - b));
  });

  it('ranks Admin above Chair above ViceChair above Secretary above ClassRep above OtherDepartment', () => {
    expect(Role.Admin).toBeGreaterThan(Role.Chair);
    expect(Role.Chair).toBeGreaterThan(Role.ViceChair);
    expect(Role.ViceChair).toBeGreaterThan(Role.Secretary);
    expect(Role.Secretary).toBeGreaterThan(Role.ClassRep);
    expect(Role.ClassRep).toBeGreaterThan(Role.OtherDepartment);
    expect(Role.OtherDepartment).toBeGreaterThan(Role.Anonymous);
  });
});
