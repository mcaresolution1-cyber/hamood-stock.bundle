import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { db } from "@/lib/db";
import { requirePagePermission } from "@/server/auth/dal";
import { previewPurge, type PurgeWhat } from "@/server/danger/purge";
import { DangerAction } from "./danger-action";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("danger"))("title") };
}

const SECTIONS: PurgeWhat[] = ["products", "warehouses", "accounts"];

/** Admin-only clean-up. Every action needs the word DELETE, and the page shows the counts first. */
export default async function DangerPage() {
  const user = await requirePagePermission("settings:manage");
  const [t, previews] = await Promise.all([
    getTranslations("danger"),
    Promise.all(SECTIONS.map((what) => previewPurge(db, what, user.id))),
  ]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("title")} description={t("subtitle")} />
      <div className="space-y-4">
        {SECTIONS.map((what, i) => (
          <DangerAction key={what} what={what} preview={previews[i]} />
        ))}
      </div>
    </div>
  );
}
