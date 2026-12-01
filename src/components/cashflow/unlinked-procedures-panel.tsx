"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { linkUnlinkedProcedureAction } from "@/app/cashflow/commissions/actions";
import { NoticeBanner } from "@/components/cashflow/commission-rate-grids";
import { ProcedureCombobox } from "@/components/cashflow/procedure-combobox";
import type { UnlinkedProcedure } from "@/lib/db/unlinked-procedures";

const money = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

const SHOWN_AT_FIRST = 8;

function shortDate(iso: string): string {
  const date = new Date(`${iso}T00:00:00`);
  return Number.isNaN(date.getTime())
    ? iso
    : date.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Procedure names typed on saved visits that are not on the price list.
 * Their lines earn ₱0 (no rate can apply); linking a name to a price-list
 * procedure fixes every line with that name at once.
 */
export function UnlinkedProceduresPanel({
  items,
  procedures,
}: {
  items: UnlinkedProcedure[];
  procedures: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [choice, setChoice] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.map((item) => [item.name, item.suggestionName ?? ""])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);

  const byName = useMemo(
    () => new Map(procedures.map((p) => [p.name.trim().toLowerCase(), p])),
    [procedures],
  );
  const names = useMemo(() => procedures.map((p) => p.name), [procedures]);

  if (items.length === 0) return null;
  const shown = showAll ? items : items.slice(0, SHOWN_AT_FIRST);
  const totalLines = items.reduce((sum, item) => sum + item.withDentist, 0);

  async function link(item: UnlinkedProcedure) {
    const picked = byName.get((choice[item.name] ?? "").trim().toLowerCase());
    if (!picked) {
      setErrors({ ...errors, [item.name]: "Pick a procedure from the price list." });
      return;
    }
    setErrors({ ...errors, [item.name]: "" });
    setBusy(item.name);
    try {
      const result = await linkUnlinkedProcedureAction({
        name: item.name,
        procedureId: picked.id,
      });
      if (!result.ok) {
        setErrors({ ...errors, [item.name]: result.message });
        return;
      }
      setNotice(result.notice ?? null);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <section
      aria-labelledby="unlinked-procedures-title"
      className="space-y-4 rounded-xl border border-amber-300 bg-amber-50/60 p-4 sm:p-6 dark:border-amber-900 dark:bg-amber-950/30"
    >
      <div>
        <h3
          id="unlinked-procedures-title"
          className="text-sm font-semibold text-amber-900 dark:text-amber-200"
        >
          Procedures not on the price list ({items.length})
        </h3>
        <p className="mt-1 text-sm text-amber-900/80 dark:text-amber-200/80">
          These names were typed on visits but are not on the price list, so
          no commission rate applies: {totalLines} line
          {totalLines === 1 ? "" : "s"} with a dentist earn ₱0. Link each name
          to the procedure it means. Every line with that name is linked and
          its commission worked out; the receipt keeps the name as typed. A
          procedure that is really new: add it under Transactions → Procedures
          and set its tier rates first.
        </p>
      </div>

      <NoticeBanner notice={notice} />

      <ul className="space-y-3">
        {shown.map((item) => (
          <li
            key={item.name}
            className="rounded-lg border border-amber-200 bg-white p-3 sm:p-4 dark:border-amber-900/60 dark:bg-zinc-950"
          >
            <div className="flex flex-col gap-3 md:flex-row md:items-end">
              <div className="min-w-0 md:w-64 md:shrink-0">
                <p className="truncate font-medium text-zinc-900 dark:text-zinc-50" title={item.name}>
                  “{item.name}”
                </p>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {item.lines} line{item.lines === 1 ? "" : "s"}
                  {item.withDentist !== item.lines ? ` (${item.withDentist} with a dentist)` : ""}
                  {" · "}
                  {money.format(item.amount)}
                  {" · "}
                  {item.firstDate === item.lastDate
                    ? shortDate(item.firstDate)
                    : `${shortDate(item.firstDate)} – ${shortDate(item.lastDate)}`}
                </p>
                {item.suggestionName && (
                  <p className="mt-0.5 text-xs text-amber-800 dark:text-amber-300">
                    Looks like “{item.suggestionName}”
                  </p>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <ProcedureCombobox
                  label="Link to"
                  value={choice[item.name] ?? ""}
                  options={names}
                  onChange={(value) => setChoice({ ...choice, [item.name]: value })}
                  error={errors[item.name] || null}
                  allowCustom={false}
                />
              </div>
              <button
                type="button"
                onClick={() => void link(item)}
                disabled={busy !== null}
                className="rounded-lg bg-amber-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-amber-700 disabled:opacity-60 md:mb-px"
              >
                {busy === item.name ? "Linking…" : "Link"}
              </button>
            </div>
          </li>
        ))}
      </ul>

      {items.length > SHOWN_AT_FIRST && (
        <button
          type="button"
          onClick={() => setShowAll(!showAll)}
          className="text-sm font-medium text-amber-800 underline-offset-2 hover:underline dark:text-amber-300"
        >
          {showAll ? "Show fewer" : `Show all ${items.length}`}
        </button>
      )}
    </section>
  );
}
