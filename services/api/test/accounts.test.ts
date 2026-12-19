import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ForbiddenException, NotFoundException } from "@nestjs/common";
import { AccountsService } from "../src/modules/accounts/accounts.service";
import { hashPassword, verifyPassword } from "../src/common/tokens";
import type { AuthUser } from "../src/common/context";

/**
 * Account administration rules.
 *
 * These run against an in-memory stand-in for Prisma, so they exercise the real
 * service: the rails, the audit rows and the session handling, without a
 * database. Each refusal is asserted as a refusal, not as "it did not throw".
 */

const PASSWORD = "OldPassw0rd1";

interface Row {
  [key: string]: unknown;
}

interface State {
  users: Row[];
  staff: Row[];
  refreshSessions: Row[];
  staffSessions: Row[];
}

function seededUser(over: Partial<Row> = {}): Row {
  return {
    id: "user-1",
    phone: "+201200000001",
    fullName: "زبون تجريبي",
    role: "CUSTOMER",
    isActive: true,
    lockedUntil: null,
    failedLoginCount: 0,
    tokenVersion: 0,
    mustChangePassword: false,
    passwordHash: hashPassword(PASSWORD),
    lastLoginAt: null,
    createdAt: new Date(),
    merchantMembers: [],
    ...over,
  };
}

function seededStaff(over: Partial<Row> = {}): Row {
  return {
    id: "staff-1",
    email: "agent@gari-go.local",
    fullName: "موظف دعم",
    roleId: "role-support",
    role: { key: "support", nameAr: "دعم فني", permissions: ["ORDERS_VIEW", "ACCOUNTS_VIEW", "ACCOUNTS_MANAGE"] },
    isActive: true,
    lockedUntil: null,
    failedLoginCount: 0,
    tokenVersion: 0,
    mustChangePassword: false,
    passwordHash: hashPassword(PASSWORD),
    lastLoginAt: null,
    deactivatedAt: null,
    createdAt: new Date(),
    ...over,
  };
}

function matches(row: Row, where: Record<string, unknown> | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, value]) => {
    if (key === "OR") {
      return (value as Array<Record<string, unknown>>).some((clause) => matches(row, clause));
    }
    if (value && typeof value === "object" && "contains" in (value as object)) {
      const term = String((value as { contains: unknown }).contains).toLowerCase();
      return String(row[key] ?? "").toLowerCase().includes(term);
    }
    if (value && typeof value === "object" && "not" in (value as object)) {
      return row[key] !== (value as { not: unknown }).not;
    }
    return row[key] === value;
  });
}

function fakePrisma(state: State) {
  const applyUpdate = (row: Row, data: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(data)) {
      if (value && typeof value === "object" && "increment" in (value as object)) {
        row[key] = Number(row[key] ?? 0) + Number((value as { increment: number }).increment);
      } else if (value !== undefined) {
        row[key] = value;
      }
    }
    return row;
  };

  const tx = {
    user: {
      findUnique: async ({ where, select }: { where: Record<string, unknown>; select?: Record<string, boolean> }) => {
        const row = state.users.find((u) => matches(u, where));
        if (!row) return null;
        if (!select) return { ...row };
        const out: Row = {};
        for (const key of Object.keys(select)) out[key] = row[key];
        return out;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        state.users.filter((u) => matches(u, where)).map((u) => ({ ...u })),
      update: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const row = state.users.find((u) => matches(u, where));
        if (!row) throw new Error("record not found");
        return { ...applyUpdate(row, data) };
      },
      count: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        state.users.filter((u) => matches(u, where)).length,
    },
    staffAccount: {
      findUnique: async ({ where }: { where: Record<string, unknown> }) => {
        const row = state.staff.find((s) => matches(s, where));
        return row ? { ...row } : null;
      },
      findMany: async ({ where }: { where?: Record<string, unknown> } = {}) =>
        state.staff.filter((s) => matches(s, where)).map((s) => ({ ...s })),
      update: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const row = state.staff.find((s) => matches(s, where));
        if (!row) throw new Error("record not found");
        return { ...applyUpdate(row, data) };
      },
    },
    refreshSession: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const rows = state.refreshSessions.filter(
          (r) => matches(r, where) && (where.revokedAt !== null || true),
        );
        rows.forEach((r) => applyUpdate(r, data));
        return { count: rows.length };
      },
    },
    staffSession: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
        const rows = state.staffSessions.filter((r) => matches(r, where));
        rows.forEach((r) => applyUpdate(r, data));
        return { count: rows.length };
      },
    },
  };

  return { runAsPlatform: async <T>(fn: (t: typeof tx) => Promise<T>): Promise<T> => fn(tx) };
}

function setup(over: { users?: Row[]; staff?: Row[]; staffSessions?: Row[] } = {}) {
  const state: State = {
    users: over.users ?? [seededUser()],
    staff: over.staff ?? [seededStaff()],
    refreshSessions: [
      { id: "rs-1", userId: "user-1", revokedAt: null },
      { id: "rs-2", userId: "user-1", revokedAt: null },
    ],
    staffSessions: over.staffSessions ?? [{ id: "ss-1", staffId: "staff-1", revokedAt: null }],
  };
  const audit = { calls: [] as Array<Record<string, unknown>>, record: async (input: Record<string, unknown>) => { audit.calls.push(input); } };
  const service = new AccountsService(fakePrisma(state) as never, audit as never);
  return { state, audit, service };
}

const supportActor: AuthUser = {
  userId: "",
  staffId: "staff-1",
  role: "STAFF",
  phone: "",
  merchantIds: [],
  email: "agent@gari-go.local",
  permissions: ["ORDERS_VIEW", "ACCOUNTS_VIEW", "ACCOUNTS_MANAGE"],
};

const ownerActor: AuthUser = { userId: "owner-1", role: "ADMIN", phone: "+201000000009", merchantIds: [] };

test("support can set a user's password: flagged, sessions ended, audited", async () => {
  const { state, audit, service } = setup();
  const result = await service.resetPassword(supportActor, "user", "user-1", { newPassword: "TempPassw0rd" }, "41.1.2.3");

  const user = state.users[0]!;
  assert.equal(verifyPassword("TempPassw0rd", String(user.passwordHash)), true, "the new password must work");
  assert.equal(user.mustChangePassword, true, "the account must be forced to choose its own password");
  assert.equal(user.tokenVersion, 1, "every token issued before the reset must stop working");
  assert.equal(result.sessionsRevoked, 2, "both refresh sessions must be revoked");

  assert.equal(audit.calls.length, 1);
  const entry = audit.calls[0]!;
  assert.equal(entry.action, "ACCOUNT_PASSWORD_RESET");
  assert.equal(entry.entityType, "user");
  assert.equal(entry.entityId, "user-1");
  assert.equal(entry.actorStaffId, "staff-1", "the actor must be recorded");
  assert.equal(entry.ip, "41.1.2.3", "the IP must be recorded");
  assert.deepEqual(entry.before, { isActive: true, mustChangePassword: false, isLocked: false, failedLoginCount: 0 });
  assert.deepEqual(entry.after, { mustChangePassword: true, sessionsRevoked: 2, tokenVersionBumped: true });

  const serialised = JSON.stringify(entry);
  assert.equal(serialised.includes("TempPassw0rd"), false, "the audit row must not carry the password");
  assert.equal(serialised.includes("scrypt$"), false, "the audit row must not carry the hash");
});

test("the result of a reset never carries a password or a hash", async () => {
  const { service } = setup();
  const result = await service.resetPassword(supportActor, "user", "user-1", { newPassword: "TempPassw0rd" });
  const serialised = JSON.stringify(result);
  assert.equal(serialised.includes("TempPassw0rd"), false);
  assert.equal(serialised.includes("scrypt$"), false);
});

test("nobody resets their own password through the admin route", async () => {
  const { service } = setup({
    staff: [seededStaff({ role: { key: "support", nameAr: "دعم فني", permissions: ["ACCOUNTS_MANAGE"] } })],
  });
  await assert.rejects(
    () => service.resetPassword(supportActor, "staff", "staff-1", { newPassword: "TempPassw0rd" }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("the owner cannot reset their own password here either", async () => {
  const { service } = setup({ users: [seededUser({ id: "owner-1", role: "ADMIN", phone: "+201000000009" })] });
  await assert.rejects(
    () => service.resetPassword(ownerActor, "user", "owner-1", { newPassword: "TempPassw0rd" }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("support cannot touch an admin account", async () => {
  const { service } = setup({
    users: [seededUser(), seededUser({ id: "admin-1", role: "ADMIN", phone: "+201000000009" })],
  });
  await assert.rejects(
    () => service.resetPassword(supportActor, "user", "admin-1", { newPassword: "TempPassw0rd" }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("support cannot reset a staff account that outranks it", async () => {
  const { service } = setup({
    staff: [
      seededStaff(),
      seededStaff({
        id: "staff-2",
        email: "boss@gari-go.local",
        role: { key: "admin", nameAr: "مدير", permissions: ["ACCOUNTS_MANAGE", "STAFF_MANAGE", "FINANCE_VIEW"] },
      }),
    ],
  });
  await assert.rejects(
    () => service.resetPassword(supportActor, "staff", "staff-2", { newPassword: "TempPassw0rd" }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("the last active admin cannot be reset", async () => {
  // Only one admin row exists in the database, so there is nobody left to
  // administer the platform if this account is handed over or deactivated.
  const { service } = setup({ users: [seededUser({ id: "admin-1", role: "ADMIN" })] });
  await assert.rejects(
    () => service.resetPassword(ownerActor, "user", "admin-1", { newPassword: "TempPassw0rd" }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("the last active admin cannot be deactivated", async () => {
  const { service } = setup({ users: [seededUser({ id: "admin-1", role: "ADMIN" })] });
  await assert.rejects(
    () => service.setActive(ownerActor, "user", "admin-1", { isActive: false }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("one of two admins can be reset", async () => {
  const { state, service } = setup({
    users: [seededUser({ id: "admin-1", role: "ADMIN" }), seededUser({ id: "admin-2", role: "ADMIN", phone: "+201000000010" })],
  });
  await service.resetPassword(ownerActor, "user", "admin-2", { newPassword: "TempPassw0rd" });
  assert.equal(state.users[1]!.mustChangePassword, true);
});

test("a reset that would set the password already in place is refused", async () => {
  const { service } = setup();
  await assert.rejects(
    () => service.resetPassword(supportActor, "user", "user-1", { newPassword: PASSWORD }),
    (error: unknown) => error instanceof BadRequestException,
  );
});

test("a weak password is refused", async () => {
  const { service } = setup();
  await assert.rejects(
    () => service.resetPassword(supportActor, "user", "user-1", { newPassword: "short" }),
    (error: unknown) => error instanceof BadRequestException,
  );
});

test("deactivating an account ends its sessions and is audited", async () => {
  const { state, audit, service } = setup();
  const result = await service.setActive(supportActor, "user", "user-1", { isActive: false }, "41.1.2.3");
  assert.equal(state.users[0]!.isActive, false);
  assert.equal(result.sessionsRevoked, 2);
  assert.equal(audit.calls[0]!.action, "ACCOUNT_DEACTIVATED");
  assert.deepEqual(audit.calls[0]!.before, { isActive: true });
  assert.deepEqual(audit.calls[0]!.after, { isActive: false, sessionsRevoked: 2 });
});

test("nobody deactivates their own account", async () => {
  const { service } = setup();
  await assert.rejects(
    () => service.setActive(supportActor, "staff", "staff-1", { isActive: false }),
    (error: unknown) => error instanceof ForbiddenException,
  );
});

test("clearing a lockout resets the counter and is audited", async () => {
  const lockedUntil = new Date(Date.now() + 60000);
  const { state, audit, service } = setup({ users: [seededUser({ lockedUntil, failedLoginCount: 5 })] });
  const result = await service.unlock(supportActor, "user", "user-1", "41.1.2.3");
  assert.equal(result.unlocked, true);
  assert.equal(state.users[0]!.lockedUntil, null);
  assert.equal(state.users[0]!.failedLoginCount, 0);
  assert.equal(audit.calls[0]!.action, "ACCOUNT_UNLOCKED");
  assert.deepEqual(audit.calls[0]!.before, { lockedUntil: lockedUntil.toISOString(), failedLoginCount: 5 });
  assert.deepEqual(audit.calls[0]!.after, { lockedUntil: null, failedLoginCount: 0 });
});

test("a staff password reset also flags the account and ends its sessions", async () => {
  const { state, audit, service } = setup({
    staff: [
      seededStaff({ id: "staff-9", email: "clerk@gari-go.local", role: { key: "orders-clerk", nameAr: "موظف طلبات", permissions: ["ORDERS_VIEW"] } }),
    ],
    staffSessions: [{ id: "ss-9", staffId: "staff-9", revokedAt: null }],
  });
  const result = await service.resetPassword(ownerActor, "staff", "staff-9", { newPassword: "TempPassw0rd" }, "41.1.2.3");
  assert.equal(state.staff[0]!.mustChangePassword, true);
  assert.equal(state.staff[0]!.tokenVersion, 1);
  assert.equal(result.sessionsRevoked, 1);
  assert.equal(audit.calls[0]!.action, "STAFF_ACCOUNT_PASSWORD_RESET");
});

test("an unknown account is a 404, not a silent success", async () => {
  const { service } = setup();
  await assert.rejects(
    () => service.resetPassword(supportActor, "user", "nope", { newPassword: "TempPassw0rd" }),
    (error: unknown) => error instanceof NotFoundException,
  );
});

test("an unknown account kind is refused", async () => {
  const { service } = setup();
  await assert.rejects(
    () => service.resetPassword(supportActor, "merchant", "user-1", { newPassword: "TempPassw0rd" }),
    (error: unknown) => error instanceof BadRequestException,
  );
});
