"use client";

import { useState, useTransition } from "react";
import { runDangerAction } from "@/server/actions/danger";
import type { PurgeWhat } from "@/server/danger/purge";

type Props = {
  what: PurgeWhat;
  title: string;
  description: string;
  preview: Record<string, number>;
};

/** One clean-up: shows what it would remove, and runs only after the user types DELETE. */
export function DangerAction({ what, title, description, preview }: Props) {
  const [word, setWord] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const total = Object.values(preview).reduce((sum, n) => sum + n, 0);

  function run() {
    startTransition(async () => {
      const result = await runDangerAction(what, word);
      if (result.ok) {
        setMessage(`Done. ${result.data.affected} row(s) affected. Reload the page to see the new counts.`);
        setWord("");
      } else {
        setMessage(`Not done: ${result.error}`);
      }
    });
  }

  return (
    <section className="rounded-lg border border-red-300 p-4">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-neutral-600">{description}</p>
      <p className="mt-2 text-sm">
        Would remove:{" "}
        {Object.entries(preview)
          .map(([table, n]) => `${table} ${n}`)
          .join(", ")}{" "}
        (total {total})
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <input
          value={word}
          onChange={(e) => setWord(e.target.value)}
          placeholder="Type DELETE to confirm"
          className="rounded border px-2 py-1 text-sm"
        />
        <button
          type="button"
          disabled={pending || word.trim() !== "DELETE"}
          onClick={run}
          className="rounded bg-red-600 px-3 py-1 text-sm text-white disabled:opacity-40"
        >
          {pending ? "Working…" : title}
        </button>
      </div>
      {message ? <p className="mt-2 text-sm">{message}</p> : null}
    </section>
  );
}
