"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  CashflowTrendCard,
  ExpenseBreakdownCard,
  IncomeExpenseCard,
  PatientsCard,
  PaymentMethodsCard,
  PopularProceduresCard,
  TargetVsActualCard,
  type TargetPeriodData,
  type TargetPeriodType,
} from "@/components/cashflow/dashboard/dashboard-cards";
import { OpsSection } from "@/components/cashflow/dashboard/ops-cards";
import { CsvUpload } from "@/components/cashflow/csv-upload";
import {
  GRANULARITY_OPTIONS,
  type Granularity,
} from "@/lib/cashflow/dashboard-metrics";
import type { OverviewData } from "@/lib/cashflow/overview-data";
import type { OverviewOps } from "@/lib/cashflow/overview-ops";
import type { Branch } from "@/lib/db/branches";
import { monthLabel, monthOf } from "@/lib/cashflow/month-range";

const currencyFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

function greetingForHour(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function CashflowOverview({
  data,
  ops,
  today,
  userName,
  targets,
  canEditTargets = false,
  branchName,
  branches = [],
  viewMonth = null,
}: {
  /** Every figure on this page, already added up by the server (see
   * `getOverviewData`): the browser gets a few hundred numbers, not the
   * transaction history. */
  data: OverviewData;
  /** The "Right now" widgets (waiting times, balances, approvals, HMO). */
  ops: OverviewOps;
  /** Today on the clinic's calendar, YYYY-MM-DD. */
  today: string;
  userName?: string;
  /** This period's admin-set target for month/quarter/year, `null` where
   * none has been set yet — fetched server-side from the `sales_targets`
   * table (see targets.ts). `null` hides the target card (used when the
   * figures are for one branch only, because targets are clinic-wide). */
  targets?: Record<TargetPeriodType, number | null> | null;
  canEditTargets?: boolean;
  /** Set when the figures cover one branch only. */
  branchName?: string;
  /** Branches offered when importing a CSV. */
  branches?: Branch[];
  /** An earlier month being viewed ("YYYY-MM"), or null for the current one. */
  viewMonth?: string | null;
}) {
  const router = useRouter();
  const thisMonth = monthOf(today);
  // The single page-wide period picker, next to the greeting — every card
  // below (besides the CSV importer and the target-vs-actual card, which
  // has its own independent period selector) reflects whichever
  // granularity is selected here. Switching it is an instant client-side
  // lookup: the server already worked out all four.
  const [granularity, setGranularity] = useState<Granularity>("monthly");

  const trendSeriesByGranularity = data.trend;
  const expenseSeriesByGranularityMap = data.expenseTrend;
  const period = data.current[granularity];

  // "This period"'s actual is just the last point of each trailing
  // series (it already ends at "now") — a different granularity name for
  // the same three periods the sales-target feature uses (month/quarter/
  // year, no semi-annual). Independent of the page-level picker above —
  // the target card has always had its own period-type selector.
  const targetPeriods: Record<TargetPeriodType, TargetPeriodData> | null =
    targets
      ? {
          month: {
            periodKey: trendSeriesByGranularity.monthly.at(-1)!.key,
            periodLabel: trendSeriesByGranularity.monthly.at(-1)!.label,
            actual: trendSeriesByGranularity.monthly.at(-1)!.total,
            target: targets.month,
          },
          quarter: {
            periodKey: trendSeriesByGranularity.quarterly.at(-1)!.key,
            periodLabel: trendSeriesByGranularity.quarterly.at(-1)!.label,
            actual: trendSeriesByGranularity.quarterly.at(-1)!.total,
            target: targets.quarter,
          },
          year: {
            periodKey: trendSeriesByGranularity.annual.at(-1)!.key,
            periodLabel: trendSeriesByGranularity.annual.at(-1)!.label,
            actual: trendSeriesByGranularity.annual.at(-1)!.total,
            target: targets.year,
          },
        }
      : null;

  const now = new Date();
  const dateLabel = now.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {greetingForHour(now.getHours())}
            {userName ? `, ${userName.split(" ")[0]}!` : "!"}
          </h2>
          <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
            {dateLabel}
            {branchName ? ` · ${branchName} branch` : ""}
          </p>
          {viewMonth && (
            <p className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-1.5 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              Showing {monthLabel(viewMonth)}
              <Link
                href="/cashflow"
                className="font-medium underline underline-offset-2"
              >
                Back to this month
              </Link>
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-end gap-3 sm:justify-end">
          <div className="flex flex-col gap-1.5">
            <label
              className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
              htmlFor="overview-month"
            >
              Month
            </label>
            <input
              id="overview-month"
              type="month"
              max={thisMonth}
              value={viewMonth ?? thisMonth}
              onChange={(event) => {
                const value = event.target.value;
                if (!value) return;
                router.push(
                  value >= thisMonth ? "/cashflow" : `/cashflow?month=${value}`,
                );
              }}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none transition-colors focus:border-amber-500 focus:ring-2 focus:ring-amber-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:ring-amber-900/40"
            />
          </div>
          <div className="flex flex-col gap-1.5">
          <label
            className="text-xs font-medium text-zinc-500 dark:text-zinc-400"
            htmlFor="overview-granularity"
          >
            Viewing by
          </label>
          <select
            id="overview-granularity"
            value={granularity}
            onChange={(event) =>
              setGranularity(event.target.value as Granularity)
            }
            className="select-chevron rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm outline-none transition-colors focus:border-amber-500 focus:ring-2 focus:ring-amber-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50 dark:focus:ring-amber-900/40"
          >
            {GRANULARITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          </div>
        </div>
      </div>

      <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Transactions" value={period.visits.toString()} />
        <StatCard
          label="Amount paid"
          hint="Billed on visits"
          value={currencyFormatter.format(period.amountPaid)}
        />
        <StatCard
          label="Collected"
          hint="Payments received"
          value={currencyFormatter.format(period.collected)}
        />
        <StatCard
          label="Net collection"
          hint="After card fees and tax"
          value={currencyFormatter.format(period.netCollection)}
        />
      </section>

      {targetPeriods && (
        <section className="grid grid-cols-1">
          <TargetVsActualCard
            periods={targetPeriods}
            canEdit={canEditTargets}
          />
        </section>
      )}

      <OpsSection ops={ops} granularity={granularity} today={today} />

      <section className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <CashflowTrendCard
            seriesByGranularity={trendSeriesByGranularity}
            granularity={granularity}
          />
        </div>
        <PaymentMethodsCard
          payments={period.payments}
          granularity={granularity}
        />
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <IncomeExpenseCard
          series={trendSeriesByGranularity[granularity]}
          expenseSeries={expenseSeriesByGranularityMap[granularity]}
          granularity={granularity}
        />
        <ExpenseBreakdownCard categories={period.expenseCategories} />
      </section>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <PatientsCard stats={period.patients} granularity={granularity} />
        <PopularProceduresCard
          procedures={period.procedures}
          granularity={granularity}
        />
      </section>

      <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950 hidden">
        <h2 className="mb-4 text-base font-semibold text-zinc-900 dark:text-zinc-50">
          Import CSV
        </h2>
        <CsvUpload branches={branches} />
      </section>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-zinc-200 bg-white p-4 sm:p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <p className="text-sm text-zinc-500 dark:text-zinc-400">{label}</p>
      <p
        className="mt-1 truncate text-xl font-semibold tracking-tight tabular-nums text-zinc-900 sm:text-2xl dark:text-zinc-50"
        title={value}
      >
        {value}
      </p>
      {hint && (
        <p className="mt-0.5 text-xs text-zinc-400 dark:text-zinc-500">{hint}</p>
      )}
    </div>
  );
}
