/**
 * `pnpm db:purge`: the same clean-up as the admin Danger zone page, from the command line.
 *
 *   pnpm db:purge -- --what=products                    dry run: prints what would be removed
 *   pnpm db:purge -- --what=warehouses --yes --admin=admin@example.com
 *   pnpm db:purge -- --what=accounts   --yes --admin=admin@example.com
 *
 * Nothing is deleted without --yes. A real run needs --admin=<email of an active ADMIN>, whose id
 * is recorded in the audit log. Uses DATABASE_URL (from .env or the environment).
 */
import "dotenv/config";
import { PrismaMariaDb } from "@prisma/adapter-mariadb";
import { PrismaClient } from "../src/generated/prisma/client";
import { mariadbConfig } from "../src/lib/db-config";
import { audit } from "../src/server/audit";
import { countRows, deactivateAccounts, previewPurge, purgeTables, tablesFor, type PurgeWhat } from "../src/server/danger/purge";

function arg(name: string): string | undefined {
  const hit = process.argv.find((a) => a.startsWith(`--${name}=`));
  return hit?.slice(name.length + 3);
}

async function main() {
  const what = arg("what") as PurgeWhat | undefined;
  if (what !== "products" && what !== "warehouses" && what !== "accounts") {
    throw new Error("Use --what=products, --what=warehouses or --what=accounts");
  }
  const db = new PrismaClient({ adapter: new PrismaMariaDb(mariadbConfig(process.env.DATABASE_URL)) });
  try {
    const preview = await previewPurge(db, what);
    console.log(`Would remove (${what}):`);
    for (const [table, n] of Object.entries(preview)) console.log(`  ${table}: ${n}`);

    if (!process.argv.includes("--yes")) {
      console.log("\nDry run. Nothing was deleted. Add --yes --admin=<email> to run it.");
      return;
    }
    const adminEmail = arg("admin");
    if (!adminEmail) throw new Error("A real run needs --admin=<email of an active ADMIN>");
    const admin = await db.user.findFirst({ where: { email: adminEmail, role: "ADMIN", active: true }, select: { id: true } });
    if (!admin) throw new Error(`No active ADMIN with email ${adminEmail}`);

    const affected = await db.$transaction(
      async (tx) => {
        if (what === "accounts") {
          const deactivated = await deactivateAccounts(tx, admin.id);
          await audit(tx, admin.id, { action: "danger.deactivateAccounts", subjectType: "user", after: { deactivated, via: "cli" } });
          return deactivated;
        }
        const tables = tablesFor(what);
        const before = await countRows(tx, tables);
        await purgeTables(tx, tables);
        await audit(tx, admin.id, {
          action: `danger.purge.${what}`,
          subjectType: what === "products" ? "product" : "warehouse",
          after: { deleted: before, via: "cli" },
        });
        return Object.values(before).reduce((sum, n) => sum + n, 0);
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    console.log(`Done. ${affected} row(s) affected.`);
  } finally {
    await db.$disconnect();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
