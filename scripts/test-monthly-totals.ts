import "dotenv/config";
import { config } from "dotenv";
config({ path: ".env.local", override: true });

/**
 * Monthly collected sales (Overview month picker, Transactions totals) and
 * typing procedures not on the price list. Uses DATABASE_URL: a TEST database.
 */
async function main() {
  const { eq, sql } = await import("drizzle-orm");
  const { db } = await import("../src/lib/db/client");
  const { transactions, payments } = await import("../src/lib/db/schema");
  const months = await import("../src/lib/cashflow/month-range");
  const inv = await import("../src/lib/db/invoices");
  const txDb = await import("../src/lib/db/transactions");
  const { getOverviewData } = await import("../src/lib/db/overview");
  const { unlistedProcedureLines } = await import("../src/lib/db/procedures");
  const { buildOverviewData } = await import("../src/lib/cashflow/overview-data");

  let fails = 0;
  const check = (name: string, ok: boolean, extra?: unknown) => {
    if (!ok) fails++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + JSON.stringify(extra)}`);
  };

  // pure
  check("month range: Feb 2028 (leap)", JSON.stringify(months.monthRange("2028-02")) === JSON.stringify({ from: "2028-02-01", to: "2028-02-29" }));
  check("addMonths across years", months.addMonths("2026-01", -1) === "2025-12" && months.addMonths("2026-12", 1) === "2027-01");
  check("wholeMonthOf: exact month", months.wholeMonthOf("2026-11-01", "2026-11-30") === "2026-11");
  check("wholeMonthOf: partial range is not a month", months.wholeMonthOf("2026-11-02", "2026-11-30") === null && months.wholeMonthOf("2026-11-01", undefined) === null);
  check("isYearMonth", months.isYearMonth("2026-09") && !months.isYearMonth("2026-13") && !months.isYearMonth("2026-9"));
  check("month label", months.monthLabel("2026-10") === "October 2026", months.monthLabel("2026-10"));
  const raw = { monthlyNet: [], monthlyExpenses: [], yearMonthly: [], yearPayments: [], yearProcedures: [], yearExpenseCategories: [], yearPatientMonths: [], patientFirstVisit: [], allTimePatients: 0,
    monthlyCollected: [{ ym: "2026-09", total: 100 }, { ym: "2026-10", total: 250 }, { ym: "2026-11", total: 40 }] };
  const built = buildOverviewData(raw, new Date("2026-10-31T00:00:00"));
  check("overview: collected for the month viewed (Oct)", built.current.monthly.collected === 250, built.current.monthly.collected);
  check("overview: collected for its quarter (Q4 = Oct + Nov)", built.current.quarterly.collected === 290, built.current.quarterly.collected);
  check("overview: older callers without collected = 0", buildOverviewData({ ...raw, monthlyCollected: undefined }, new Date("2026-10-31T00:00:00")).current.monthly.collected === 0);

  // database
  const ctx = { userId: "1b14c8a2-1788-4dbc-97d6-d7629b68cf61", userName: "Test Runner", isAdmin: true, canEditCleared: true };
  const PATIENT = "ZZ Monthly Totals";
  const BRANCH = "25c705b9-48f6-4631-a4a2-5d4e8afb3dcc";
  const lineOf = (procedure: string, unitPrice: number) => ({ id: "", procedure, unitPrice, quantity: 1, teeth: "", discountTypeId: "", discountReason: "", discountMode: "" as const, discountValue: 0, vatType: "non_vat" as const, loaNumber: "" });
  const base = { invoiceNumber: "", patientName: PATIENT, transactionType: "Visit", visitType: "" as const, branchId: BRANCH, remarks: "", discountIdType: "", discountIdNumber: "", recallDate: "", recallReason: "", loeNumber: "", dentist: "", transferDentist: "" };
  const cleanup = async () => {
    const rows = await db.selectDistinct({ id: transactions.invoiceId }).from(transactions).where(eq(transactions.patientName, PATIENT));
    for (const r of rows) if (r.id) await inv.deleteInvoice(r.id, ctx as never).catch(() => undefined);
    await db.execute(sql`delete from transactions where patient_name = ${PATIENT}`);
  };
  await cleanup();
  try {
    // Two visits in Sep 2025: one paid in full (1,000), one partly (500 of 3,000).
    const a = await inv.createInvoice({ ...base, date: "2025-09-10", lines: [lineOf("Consultation", 1000)], payment: { amount: 1000, paymentType: "Cash", referenceNo: "" } } as never, ctx as never);
    const b = await inv.createInvoice({ ...base, date: "2025-09-20", lines: [lineOf("Ortho Adj", 1000), lineOf("Lost Bracket", 2000)], payment: { amount: 500, paymentType: "Cash", referenceNo: "" } } as never, ctx as never);
    check("test visits saved", a.ok && b.ok, { a, b });
    const bId = (b as { invoiceId: string }).invoiceId;
    // Payments: put them in Sep 2025 (Manila), and a later one for visit b in Oct 2025.
    await db.execute(sql`update payments set paid_at = '2025-09-20T03:00:00Z' where invoice_id in (select invoice_id from transactions where patient_name = ${PATIENT})`);
    await db.insert(payments).values({ invoiceId: bId, amount: "700", paymentType: "GCash", paidAt: new Date("2025-10-01T01:00:00Z") });

    const sep = months.monthRange("2025-09");
    const totals = await txDb.getTransactionsTotals({ q: PATIENT, from: sep.from, to: sep.to });
    check("totals: 2 visits", totals.visits === 2, totals);
    check("totals: billed 4,000", totals.billed === 4000, totals);
    check("totals: collected 2,200 (all payments on those visits)", totals.collected === 2200, totals);
    check("totals: balance 1,800", totals.balance === 1800, totals);
    const searchOne = await txDb.getTransactionsTotals({ q: "Lost Bracket", from: sep.from, to: sep.to });
    check("totals: a search matching one line counts the whole visit", searchOne.visits >= 1 && searchOne.billed >= 3000, searchOne);

    const sepOverview = await getOverviewData({ branchId: BRANCH, referenceDate: new Date("2025-09-30T00:00:00") });
    const octOverview = await getOverviewData({ branchId: BRANCH, referenceDate: new Date("2025-10-31T00:00:00") });
    check("overview Sep 2025: collected includes the 1,500 paid in Sep", sepOverview.current.monthly.collected >= 1500, sepOverview.current.monthly.collected);
    check("overview Oct 2025: the 700 paid on Oct 1 (Manila) counts in October", octOverview.current.monthly.collected >= 700, octOverview.current.monthly.collected);
    const otherBranch = await getOverviewData({ branchId: "00000000-0000-0000-0000-000000000000", referenceDate: new Date("2025-10-31T00:00:00") });
    check("overview: another branch doesn't see these payments", otherBranch.current.monthly.collected === 0, otherBranch.current.monthly.collected);

    // Typed procedure names.
    const un = await unlistedProcedureLines([{ procedure: "Lost Bracket" }, { procedure: "Loss Bracket" }, { procedure: "No procedures yet" }, { procedure: "  consultation " }]);
    check("unlisted: only 'Loss Bracket' (line 2)", un.length === 1 && un[0].index === 1 && un[0].name === "Loss Bracket", un);
    const kept = await unlistedProcedureLines([{ id: "L1", procedure: "Ortho Balance" }, { id: "", procedure: "Retainers Install" }], [{ id: "L1", procedure: "ortho balance" }]);
    check("unlisted: an old line keeping its name is allowed", kept.length === 1 && kept[0].name === "Retainers Install", kept);
  } finally {
    await cleanup();
  }
  console.log(fails === 0 ? "\nALL PASS" : `\n${fails} FAILED`);
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
