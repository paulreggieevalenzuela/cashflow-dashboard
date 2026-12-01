"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  buildTransactionsSearch,
  type TransactionsQueryParams,
} from "@/lib/cashflow/transactions-query";
import {
  addMonths,
  monthLabel,
  monthOf,
  monthRange,
  wholeMonthOf,
} from "@/lib/cashflow/month-range";
import type { TransactionsTotals } from "@/lib/db/transactions";

const money = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

/**
 * Billed, collected and balance for every visit the list shows (all pages,
 * with the current filters), with one-tap month filters.
 */
export function TransactionsTotalsBar({
  totals,
  query,
  today,
}: {
  totals: TransactionsTotals;
  query: TransactionsQueryParams;
  /** Today on the clinic's calendar, YYYY-MM-DD. */
  today: string;
}) {
  const router = useRouter();
  const thisMonth = monthOf(today);
  const lastMonth = addMonths(thisMonth, -1);
  const selectedMonth = wholeMonthOf(query.from, query.to);

  const hrefFor = (month: string | null) => {
    const range = month ? monthRange(month) : { from: undefined, to: undefined };
    return `/cashflow/transactions${buildTransactionsSearch(query, { ...range, page: 1 })}`;
  };

  const period = selectedMonth
    ? monthLabel(selectedMonth)
    : query.from || query.to
      ? `${query.from || "start"} to ${query.to || "today"}`
      : "all dates";

  const chip = (active: boolean) =>
    `rounded-full border px-3 py-1 font-medium transition-colors ${
      active
        ? "border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
        : "border-zinc-300 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
    }`;

  return (
    <section
      aria-label="Totals"
      className="space-y-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="text-zinc-500 dark:text-zinc-400">Month:</span>
        <Link href={hrefFor(thisMonth)} className={chip(selectedMonth === thisMonth)}>
          This month
        </Link>
        <Link href={hrefFor(lastMonth)} className={chip(selectedMonth === lastMonth)}>
          Last month
        </Link>
        <label className="flex items-center gap-1.5">
          <span className="sr-only">Pick a month</span>
          <input
            type="month"
            max={thisMonth}
            value={selectedMonth ?? ""}
            onChange={(event) => {
              if (event.target.value) router.push(hrefFor(event.target.value));
            }}
            className="rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200"
          />
        </label>
        {(query.from || query.to) && (
          <Link href={hrefFor(null)} className={chip(false)}>
            All dates
          </Link>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Figure label="Visits" value={totals.visits.toLocaleString("en-PH")} />
        <Figure label="Billed" value={money.format(totals.billed)} />
        <Figure label="Collected" value={money.format(totals.collected)} strong />
        <Figure
          label="Balance"
          value={money.format(totals.balance)}
          tone={totals.balance > 0 ? "warn" : undefined}
        />
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        For the {totals.visits.toLocaleString("en-PH")} visit
        {totals.visits === 1 ? "" : "s"} listed ({period}, every page). Collected
        is what has been paid on these visits so far; the Overview shows what
        was received in a month.
      </p>
    </section>
  );
}

function Figure({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: "warn";
}) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
      <p
        className={`truncate text-base tabular-nums sm:text-lg ${
          strong ? "font-semibold" : "font-medium"
        } ${
          tone === "warn"
            ? "text-amber-700 dark:text-amber-400"
            : "text-zinc-900 dark:text-zinc-50"
        }`}
        title={value}
      >
        {value}
      </p>
    </div>
  );
}
