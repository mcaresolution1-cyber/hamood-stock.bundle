/**
 * Destructive clean-up shared by the admin "Danger zone" page and `pnpm db:purge`.
 * Deletes children before parents; foreign-key checks are switched off for the duration of the
 * purge and turned back on afterwards, on the same connection, inside the caller's transaction.
 * Nothing here runs unless the caller has already checked the user's permission and confirmation.
 */
import type { Prisma, PrismaClient } from "@/generated/prisma/client";

export type PurgeWhat = "products" | "warehouses" | "accounts";

export type Client = PrismaClient | Prisma.TransactionClient;

/** Stock history: every entry, its lines, levels, approvals, returns, attachments and line costs. */
const STOCK_HISTORY_TABLES = [
  "LineCost",
  "EntryAttachment",
  "SupplierReturn",
  "ApprovalRequest",
  "StockEntryLine",
  "StockEntry",
  "Attachment",
] as const;

/** Products, their costs, reorder levels, category links, stock levels and photos — plus all stock history. */
export const PRODUCT_TABLES = [
  ...STOCK_HISTORY_TABLES,
  "StockLevel",
  "ProductCost",
  "ProductReorder",
  "ProductCategory",
  "Product",
  "ProductImage",
] as const;

/** Warehouses and everything that points at them. Products stay; their stock history goes. */
export const WAREHOUSE_TABLES = [
  ...STOCK_HISTORY_TABLES,
  "StockLevel",
  "ProductReorder",
  "_UserWarehouses",
  "Warehouse",
] as const;

export function tablesFor(what: Exclude<PurgeWhat, "accounts">): readonly string[] {
  return what === "products" ? PRODUCT_TABLES : WAREHOUSE_TABLES;
}

/** Row count per table, for the preview and the audit record. */
export async function countRows(db: Client, tables: readonly string[]): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const table of tables) {
    const [row] = await db.$queryRawUnsafe<{ n: bigint | number }[]>(`SELECT COUNT(*) AS n FROM \`${table}\``);
    counts[table] = Number(row.n);
  }
  return counts;
}

/** What a purge would affect, without changing anything. `exceptUserId`: the admin who stays active. */
export async function previewPurge(db: Client, what: PurgeWhat, exceptUserId?: string): Promise<Record<string, number>> {
  if (what === "accounts") {
    return { activeUsers: await db.user.count({ where: { active: true, id: { not: exceptUserId } } }) };
  }
  return countRows(db, tablesFor(what));
}

/** Empties the given tables (children first, as listed). Must run inside a transaction. */
export async function purgeTables(tx: Prisma.TransactionClient, tables: readonly string[]): Promise<void> {
  await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 0");
  try {
    for (const table of tables) {
      // rules-allow: hard-delete — explicit admin clean-up, confirmed by the user and written to the audit log
      await tx.$executeRawUnsafe(`DELETE FROM \`${table}\``);
    }
  } finally {
    await tx.$executeRawUnsafe("SET FOREIGN_KEY_CHECKS = 1");
  }
}

/**
 * "Reset accounts": every active user except the acting admin is deactivated and signed out.
 * Users are never deleted, because the audit log and stock records point at them.
 */
export async function deactivateAccounts(tx: Prisma.TransactionClient, exceptUserId: string): Promise<number> {
  const result = await tx.user.updateMany({
    where: { active: true, id: { not: exceptUserId } },
    data: { active: false, passwordChangedAt: new Date() },
  });
  return result.count;
}
