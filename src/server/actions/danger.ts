"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/lib/db";
import { requirePermission } from "@/server/auth/dal";
import { audit } from "@/server/audit";
import { countRows, deactivateAccounts, purgeTables, tablesFor } from "@/server/danger/purge";
import { guarded, UserFacingError, type ActionResult } from "./result";

const CONFIRM_WORD = "DELETE";

const kindSchema = z.enum(["products", "warehouses", "accounts"]);

/**
 * Runs one clean-up for an ADMIN (settings:manage). The user must type DELETE to confirm.
 * Everything happens in one transaction, and the audit row is written in that same transaction.
 */
export async function runDangerAction(what: unknown, confirm: unknown): Promise<ActionResult<{ affected: number }>> {
  return guarded(async () => {
    const actor = await requirePermission("settings:manage");
    const kind = kindSchema.parse(what);
    if (String(confirm ?? "").trim() !== CONFIRM_WORD) throw new UserFacingError("danger.errors.confirm");

    const affected = await db.$transaction(
      async (tx) => {
        if (kind === "accounts") {
          const deactivated = await deactivateAccounts(tx, actor.id);
          await audit(tx, actor.id, { action: "danger.deactivateAccounts", subjectType: "user", after: { deactivated } });
          return deactivated;
        }
        const tables = tablesFor(kind);
        const before = await countRows(tx, tables);
        await purgeTables(tx, tables);
        const total = Object.values(before).reduce((sum, n) => sum + n, 0);
        await audit(tx, actor.id, {
          action: `danger.purge.${kind}`,
          subjectType: kind === "products" ? "product" : "warehouse",
          after: { deleted: before },
        });
        return total;
      },
      { timeout: 120_000, maxWait: 10_000 },
    );

    revalidatePath("/", "layout");
    return { affected };
  });
}
