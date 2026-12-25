/** Admin Danger zone: permission, confirmation, and what each clean-up removes and keeps. */
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Role } from "@/generated/prisma/enums";
import { runDangerAction } from "@/server/actions/danger";
import { previewPurge, purgeTables } from "@/server/danger/purge";
import { createEntry } from "@/server/stock/createEntry";
import { signInAs } from "../helpers/auth";
import { makeProduct, makeUser, makeWarehouse, resetDatabase, testDb } from "../helpers/db";
import { expectLedgerMatchesLevels, level } from "../helpers/ledger";

vi.mock("@/auth", () => ({ auth: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db", async () => ({ db: (await import("../helpers/db")).testDb }));

beforeEach(resetDatabase);
afterAll(() => testDb.$disconnect());

async function withStock() {
  const admin = await makeUser("ADMIN");
  const from = await makeWarehouse();
  const to = await makeWarehouse();
  const staff = await makeUser("STAFF", [from.id]);
  const product = await makeProduct();
  const actor = { id: admin.id, role: "ADMIN" as Role, warehouseIds: [] };
  await createEntry(testDb, actor, { direction: "IN", reason: "OPENING_STOCK", warehouseId: from.id, lines: [{ productId: product.id, quantity: 10 }] });
  await createEntry(testDb, actor, { direction: "OUT", reason: "NOON_ORDER", warehouseId: from.id, reference: "N1", lines: [{ productId: product.id, quantity: 2 }] });
  signInAs(admin);
  return { admin, staff, from, to, product, actor };
}

async function expectNoStockHistory() {
  expect(await testDb.stockEntry.count()).toBe(0);
  expect(await testDb.stockEntryLine.count()).toBe(0);
  expect(await testDb.stockLevel.count()).toBe(0);
}

describe("runDangerAction", () => {
  it.each(["MANAGER", "STAFF", "TECHNICIAN", "ACCOUNTANT", "VIEWER"] as Role[])("refuses %s", async (role) => {
    await withStock();
    signInAs(await makeUser(role));
    expect(await runDangerAction("products", "DELETE")).toEqual({ ok: false, error: "errors.forbidden" });
    expect(await testDb.stockEntry.count()).toBe(2);
  });

  it("changes nothing without the word DELETE or with an unknown clean-up", async () => {
    await withStock();
    for (const word of ["", "delete", null]) {
      expect(await runDangerAction("products", word)).toMatchObject({ ok: false, error: "danger.errors.confirm" });
    }
    expect(await runDangerAction("User", "DELETE")).toMatchObject({ ok: false, error: "errors.invalidInput" });
    expect(await testDb.stockEntry.count()).toBe(2);
    expect(await testDb.auditLog.count()).toBe(0);
  });

  it("products: removes products and all stock history, keeps warehouses and users, and is audited", async () => {
    const { admin } = await withStock();
    expect(await runDangerAction("products", "DELETE")).toMatchObject({ ok: true });
    await expectNoStockHistory();
    expect(await testDb.product.count()).toBe(0);
    expect(await testDb.productCategory.count()).toBe(0);
    expect(await testDb.warehouse.count()).toBe(2);
    expect(await testDb.user.count({ where: { active: true } })).toBe(2);
    const log = await testDb.auditLog.findMany();
    expect(log).toHaveLength(1);
    expect(log[0]).toMatchObject({ actorId: admin.id, action: "danger.purge.products", after: { deleted: { StockEntry: 2, Product: 1 } } });
  });

  it("warehouses: removes warehouses, assignments and stock history, keeps products; stock can start again", async () => {
    const { staff, product, actor } = await withStock();
    expect(await runDangerAction("warehouses", "DELETE")).toMatchObject({ ok: true });
    await expectNoStockHistory();
    expect(await testDb.warehouse.count()).toBe(0);
    expect(await testDb.product.count()).toBe(1);
    const after = await testDb.user.findUniqueOrThrow({ where: { id: staff.id }, include: { warehouses: true } });
    expect(after.warehouses).toEqual([]);

    const w = await makeWarehouse();
    await createEntry(testDb, actor, { direction: "IN", reason: "OPENING_STOCK", warehouseId: w.id, lines: [{ productId: product.id, quantity: 3 }] });
    expect(await level(product.id, w.id)).toBe(3);
    await expectLedgerMatchesLevels();
  });

  it("accounts: deactivates everyone but the acting admin, and the preview says so", async () => {
    const { admin } = await withStock();
    expect(await previewPurge(testDb, "accounts", admin.id)).toEqual({ activeUsers: 1 });
    expect(await runDangerAction("accounts", "DELETE")).toEqual({ ok: true, data: { affected: 1 } });
    expect(await testDb.user.findMany({ where: { active: true }, select: { id: true } })).toEqual([{ id: admin.id }]);
    expect(await testDb.stockEntry.count()).toBe(2);
  });
});

describe("purgeTables", () => {
  it("rolls everything back on failure and leaves foreign-key checks on", async () => {
    await withStock();
    await testDb.$transaction(async (tx) => {
      await expect(purgeTables(tx, ["StockEntryLine", "NoSuchTable"])).rejects.toThrow();
      const [row] = await tx.$queryRaw<{ v: bigint | number }[]>`SELECT @@FOREIGN_KEY_CHECKS AS v`;
      expect(Number(row.v)).toBe(1);
      throw new Error("roll back");
    }).catch((e: Error) => expect(e.message).toBe("roll back"));
    expect(await testDb.stockEntryLine.count()).toBe(2);
  });
});
