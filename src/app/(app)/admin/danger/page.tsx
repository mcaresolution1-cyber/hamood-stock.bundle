import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePagePermission } from "@/server/auth/dal";
import { previewPurge, type PurgeWhat } from "@/server/danger/purge";
import { DangerAction } from "./danger-action";

export const metadata: Metadata = { title: "Danger zone" };

const SECTIONS: { what: PurgeWhat; title: string; description: string }[] = [
  {
    what: "products",
    title: "Delete all products",
    description:
      "Removes every product, its photos, costs, reorder levels and stock levels, and ALL stock history (entries, approvals, returns). Warehouses and users stay.",
  },
  {
    what: "warehouses",
    title: "Delete all warehouses",
    description:
      "Removes every warehouse, its stock levels, reorder levels, user assignments and ALL stock history. Products stay.",
  },
  {
    what: "accounts",
    title: "Reset accounts",
    description:
      "Deactivates every other user and signs them out. Users are not deleted, so the audit log stays intact. You stay signed in.",
  },
];

/** Admin-only clean-up. Every action needs the word DELETE, and the page shows the counts first. */
export default async function DangerPage() {
  await requirePagePermission("settings:manage");
  const previews = await Promise.all(SECTIONS.map((s) => previewPurge(db, s.what)));
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Danger zone" description="Permanent clean-up for admins. These actions cannot be undone." />
      <div className="space-y-4">
        {SECTIONS.map((section, i) => (
          <DangerAction
            key={section.what}
            what={section.what}
            title={section.title}
            description={section.description}
            preview={previews[i]}
          />
        ))}
      </div>
    </div>
  );
}
