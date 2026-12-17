import { auth } from "@/lib/auth/access";
import { can } from "@/lib/auth/guards";
import { CashflowOverview } from "@/components/cashflow/cashflow-overview";
import { currentPeriodKeys } from "@/lib/cashflow/dashboard-metrics";
import { todayInManila } from "@/lib/cashflow/visit-status";
import { getBranchById, listBranches } from "@/lib/db/branches";
import { getBranchBreakdown, getOverviewData } from "@/lib/db/overview";
import { getBranchPolicy } from "@/lib/auth/branch-policy";
import { getOverviewOps } from "@/lib/db/overview-ops";
import { getSalesTarget } from "@/lib/db/targets";
import { isYearMonth, monthOf, monthRange } from "@/lib/cashflow/month-range";

/**
 * The Overview. Every figure is added up by the database and only the
 * results are sent to the browser (see `getOverviewData`).
 *
 * Branches (December 2026): someone who may see every clinic (an admin, or
 * an account with no clinic ticked) starts on All branches, with a "By
 * branch" card comparing them, and can pick one clinic (`?branch=<id>`).
 * Someone with several clinics picks among theirs; someone with one clinic
 * sees that clinic only, like the Day end report.
 */
export default async function CashflowPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; branch?: string }>;
}) {
  const [session, params, branches] = await Promise.all([
    auth(),
    searchParams,
    listBranches(),
  ]);
  const policy = await getBranchPolicy(session, branches);
  // Every clinic: admins, and accounts with no clinic ticked.
  const seesAll =
    policy.allowedBranchIds === null || policy.allowedBranchIds.length === 0;
  const choices = seesAll
    ? branches
    : branches.filter((b) => policy.allowedBranchIds?.includes(b.id));
  const requested = choices.find((b) => b.id === params.branch)?.id ?? null;
  const branchId = seesAll
    ? requested
    : (requested ?? policy.branchId ?? choices[0]?.id ?? null);

  // "Today" on the clinic's calendar (Manila), parsed as a local date so the
  // current month / quarter / year do not depend on the server's time zone.
  // `?month=YYYY-MM` shows an earlier month (or its quarter / year): the
  // figures are worked out as on that month's last day. The "Right now"
  // cards always stay on today.
  const today = todayInManila();
  const thisMonth = monthOf(today);
  const viewMonth =
    isYearMonth(params.month) && params.month < thisMonth && params.month >= "2000-01"
      ? params.month
      : null;
  const referenceDate = new Date(
    `${viewMonth ? monthRange(viewMonth).to : today}T00:00:00`,
  );
  const todayDate = new Date(`${today}T00:00:00`);
  const periodKeys = currentPeriodKeys(referenceDate);

  // The approval card is for people who give a check.
  const withApprovals =
    can(session, "transaction.verify") || can(session, "transaction.verify_hq");

  const [data, ops, byBranch, branch, monthTarget, quarterTarget, yearTarget] =
    await Promise.all([
      getOverviewData({ branchId, referenceDate }),
      getOverviewOps({ branchId, referenceDate: todayDate, withApprovals }),
      // All branches: each clinic side by side.
      seesAll && !branchId
        ? getBranchBreakdown({ referenceDate })
        : Promise.resolve(null),
      branchId ? getBranchById(branchId) : Promise.resolve(undefined),
      // The clinic-wide targets are not compared with one branch's figures.
      branchId ? Promise.resolve(null) : getSalesTarget("month", periodKeys.month),
      branchId ? Promise.resolve(null) : getSalesTarget("quarter", periodKeys.quarter),
      branchId ? Promise.resolve(null) : getSalesTarget("year", periodKeys.year),
    ]);

  return (
    <CashflowOverview
      data={data}
      ops={ops}
      today={today}
      viewMonth={viewMonth}
      userName={session?.user.name ?? session?.user.email ?? undefined}
      targets={
        branchId
          ? null
          : {
              month: monthTarget?.targetAmount ?? null,
              quarter: quarterTarget?.targetAmount ?? null,
              year: yearTarget?.targetAmount ?? null,
            }
      }
      canEditTargets={can(session, "targets.edit")}
      branchName={branch?.name}
      branches={branches}
      branchId={branchId}
      branchChoices={choices.map((b) => ({ id: b.id, name: b.name }))}
      canSeeAllBranches={seesAll}
      byBranch={byBranch}
    />
  );
}
