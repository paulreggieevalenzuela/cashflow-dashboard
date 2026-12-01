import { auth } from "@/lib/auth/access";
import { can } from "@/lib/auth/guards";
import { CashflowOverview } from "@/components/cashflow/cashflow-overview";
import { currentPeriodKeys } from "@/lib/cashflow/dashboard-metrics";
import { todayInManila } from "@/lib/cashflow/visit-status";
import { getBranchById, listBranches } from "@/lib/db/branches";
import { getOverviewData } from "@/lib/db/overview";
import { getOverviewOps } from "@/lib/db/overview-ops";
import { getSalesTarget } from "@/lib/db/targets";
import { isYearMonth, monthOf, monthRange } from "@/lib/cashflow/month-range";

/**
 * The Overview. Every figure is added up by the database and only the
 * results are sent to the browser (see `getOverviewData`). An admin, or
 * someone with no branch, sees all branches; anyone else sees their own
 * branch only, like the Day end report.
 */
export default async function CashflowPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const [session, params] = await Promise.all([auth(), searchParams]);
  const isAdmin = session?.user.role === "admin";
  // Owners and admins see every clinic. Anyone else sees their home clinic
  // (the first one ticked for them), or everything when none is ticked.
  const ownBranches = session?.user.branchIds ?? [];
  const home = session?.user.branchId ?? null;
  const branchId = isAdmin
    ? null
    : home && ownBranches.includes(home)
      ? home
      : (ownBranches[0] ?? null);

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

  const [data, ops, branches, branch, monthTarget, quarterTarget, yearTarget] =
    await Promise.all([
      getOverviewData({ branchId, referenceDate }),
      getOverviewOps({ branchId, referenceDate: todayDate, withApprovals }),
      listBranches(),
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
    />
  );
}
