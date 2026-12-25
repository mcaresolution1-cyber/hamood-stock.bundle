"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useMessage } from "@/components/use-message";
import { runAction } from "@/lib/run-action";
import { runDangerAction } from "@/server/actions/danger";
import type { PurgeWhat } from "@/server/danger/purge";

/** Same word in both languages; the server checks it again. */
const CONFIRM_WORD = "DELETE";

/** One clean-up: shows what it would remove, and runs only after the user types DELETE. */
export function DangerAction({ what, preview }: { what: PurgeWhat; preview: Record<string, number> }) {
  const t = useTranslations("danger");
  const tAll = useTranslations();
  const message = useMessage();
  const router = useRouter();
  const inputId = useId();
  const [word, setWord] = useState("");
  const [pending, startTransition] = useTransition();
  const rows = Object.entries(preview).filter(([, n]) => n > 0);
  const total = rows.reduce((sum, [, n]) => sum + n, 0);
  const title = t(`sections.${what}.title`);

  function label(name: string): string {
    const key = `audit.fields.${name}` as Parameters<typeof tAll.has>[0];
    return tAll.has(key) ? String(tAll(key as Parameters<typeof tAll>[0])) : name;
  }

  function run() {
    startTransition(async () => {
      // No retry: after a lost connection the admin should check the counts first.
      const result = await runAction(() => runDangerAction(what, word));
      if (result.ok) {
        toast.success(t(what === "accounts" ? "deactivated" : "deleted", { count: result.data.affected }));
        setWord("");
        router.refresh();
      } else {
        toast.error(message(result.error, result.params));
      }
    });
  }

  return (
    <section className="rounded-lg border border-destructive/40 p-4">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{t(`sections.${what}.description`)}</p>
      {total === 0 ? (
        <p className="mt-3 text-sm">{t("nothing")}</p>
      ) : (
        <div className="mt-3 text-sm">
          <p className="font-medium">{what === "accounts" ? t("wouldDeactivate") : t("wouldRemove", { total })}</p>
          <ul className="mt-1 grid gap-x-6 sm:grid-cols-2">
            {rows.map(([name, n]) => (
              <li key={name} className="flex justify-between gap-4">
                <span>{label(name)}</span>
                <span className="tabular-nums">{n}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      <label htmlFor={inputId} className="mt-4 block text-sm">
        {t("confirmLabel", { word: CONFIRM_WORD })}
      </label>
      <div className="mt-1 flex flex-col gap-2 sm:flex-row">
        <Input
          id={inputId}
          dir="ltr"
          autoComplete="off"
          value={word}
          onChange={(e) => setWord(e.target.value)}
          disabled={pending}
          className="sm:max-w-56"
        />
        <Button type="button" variant="destructive" disabled={pending || total === 0 || word.trim() !== CONFIRM_WORD} onClick={run}>
          {pending ? t("working") : title}
        </Button>
      </div>
    </section>
  );
}
