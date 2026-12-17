/**
 * Dentist commission report: every procedure line a dentist did in a period,
 * with the commission it earned, subtotalled per dentist. Pure (no database,
 * no React) so the screen, the CSV and the Excel file share the same numbers.
 * The database side is `src/lib/db/commission-report.ts`.
 *
 * The commission on each line is the amount stored when the line was saved
 * (see `computeCommission` in pricing.ts), so a later rate change never
 * rewrites past commission.
 */

import {
  commissionBase,
  isHmoPayment,
  isXrayProcedure,
  round2,
} from "@/lib/cashflow/pricing";
import { formatSheetDate, isValidIsoDate } from "@/lib/cashflow/day-end";
import type { Cell, SheetInput } from "@/lib/cashflow/xlsx";

export type CommissionRow = {
  /** Visit date, YYYY-MM-DD. */
  date: string;
  visitId: string;
  patientName: string;
  dentist: string;
  branchName: string;
  procedure: string;
  paymentType: string;
  /** What the line netted after card fees and tax: the base for the rate. */
  netCollection: number;
  commission: number;
  /** Set on a transferred patient's lines: who the commission is shared
   * with, e.g. "50% — shared with Katherine Roldan (transferred)". Blank
   * on an ordinary line. */
  note?: string;
  /**
   * The rate used, as worked out from today's rates (every saved line is
   * recalculated when a rate changes), e.g. "10%", "10% (HMO)", "₱250 (HMO)".
   * Blank when the dentist has no rate for the procedure.
   */
  rateLabel?: string;
  /**
   * Why a line has no rate (only when `rateLabel` is blank), e.g. "Not on
   * the price list" or "Dentist has no tier", so it can be fixed.
   */
  noRateReason?: string;
};

export const NO_RATE_TEXT = "No rate set";

/** The Rate column: the rate used, or "No rate set" so a missing rate stands out. */
export function rateText(row: CommissionRow): string {
  if (row.rateLabel !== undefined) {
    return row.rateLabel || row.noRateReason || NO_RATE_TEXT;
  }
  const percent = effectivePercent(row);
  if (!isHmoPayment(row.paymentType)) return percent;
  return percent ? `${percent} (HMO)` : "HMO";
}

/** The columns the report's lines can be ordered by. */
export const COMMISSION_SORT_KEYS = [
  "date",
  "dentist",
  "patient",
  "procedure",
  "branch",
  "net",
  "commission",
] as const;
export type CommissionSortKey = (typeof COMMISSION_SORT_KEYS)[number];
export type CommissionSortDir = "asc" | "desc";

export const COMMISSION_SORT_LABELS: Record<CommissionSortKey, string> = {
  date: "Date",
  dentist: "Dentist",
  patient: "Patient name",
  procedure: "Procedure",
  branch: "Branch",
  net: "Net collection",
  commission: "Commission",
};

/** Date, oldest first, unless the person picks another order. */
export const DEFAULT_COMMISSION_SORT: CommissionSortKey = "date";
export const DEFAULT_COMMISSION_DIR: CommissionSortDir = "asc";

export type CommissionReport = {
  /** YYYY-MM-DD, inclusive. */
  from: string;
  to: string;
  branchName: string;
  /** "All dentists" or one dentist's name. */
  dentistLabel: string;
  /** How `rows` are ordered. */
  sort: CommissionSortKey;
  dir: CommissionSortDir;
  rows: CommissionRow[];
};

/**
 * Orders the lines. Whatever the chosen column, lines that tie keep the
 * oldest-first order (date, then visit) — so "Dentist" lists each dentist's
 * lines in date order. `rows` must arrive oldest first (the database query
 * does that); the sort is stable.
 */
export function sortCommissionRows(
  rows: CommissionRow[],
  key: CommissionSortKey,
  dir: CommissionSortDir,
): CommissionRow[] {
  const sign = dir === "desc" ? -1 : 1;
  const text = (a: string, b: string) =>
    a.localeCompare(b, "en", { sensitivity: "base", numeric: true });
  const compare = (a: CommissionRow, b: CommissionRow): number => {
    switch (key) {
      case "date":
        return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
      case "dentist":
        return text(a.dentist, b.dentist);
      case "patient":
        return text(a.patientName, b.patientName);
      case "procedure":
        return text(a.procedure, b.procedure);
      case "branch":
        return text(a.branchName, b.branchName);
      case "net":
        return a.netCollection - b.netCollection;
      case "commission":
        return a.commission - b.commission;
    }
  };
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const primary = compare(a.row, b.row) * sign;
      if (primary !== 0) return primary;
      if (key !== "date") {
        if (a.row.date !== b.row.date) return a.row.date < b.row.date ? -1 : 1;
      }
      if (a.row.visitId !== b.row.visitId) {
        return a.row.visitId < b.row.visitId ? -1 : 1;
      }
      return a.index - b.index;
    })
    .map((item) => item.row);
}

export type DentistCommissionTotal = {
  dentist: string;
  lines: number;
  netCollection: number;
  commission: number;
  /** Lines with money collected but no commission (no rate set, or an HMO
   * procedure with no HMO rate). */
  linesWithoutCommission: number;
};

export function summarizeCommission(rows: CommissionRow[]): {
  perDentist: DentistCommissionTotal[];
  totals: { lines: number; netCollection: number; commission: number };
} {
  const byDentist = new Map<string, DentistCommissionTotal>();
  for (const row of rows) {
    const entry = byDentist.get(row.dentist) ?? {
      dentist: row.dentist,
      lines: 0,
      netCollection: 0,
      commission: 0,
      linesWithoutCommission: 0,
    };
    entry.lines += 1;
    entry.netCollection = round2(entry.netCollection + row.netCollection);
    entry.commission = round2(entry.commission + row.commission);
    if (row.commission === 0 && row.netCollection > 0) {
      entry.linesWithoutCommission += 1;
    }
    byDentist.set(row.dentist, entry);
  }
  const perDentist = [...byDentist.values()].sort((a, b) =>
    a.dentist.localeCompare(b.dentist),
  );
  return {
    perDentist,
    totals: {
      lines: rows.length,
      netCollection: round2(
        perDentist.reduce((sum, item) => sum + item.netCollection, 0),
      ),
      commission: round2(
        perDentist.reduce((sum, item) => sum + item.commission, 0),
      ),
    },
  };
}

/**
 * Commission as a percent of what it was worked out on: the net collection
 * without VAT (÷ 1.12), the full amount for Ortho and for X-rays (which earn
 * a fixed peso value). "" when there is nothing to compare.
 */
export function effectivePercent(row: {
  netCollection: number;
  commission: number;
  procedure?: string;
  vatType?: string | null;
}): string {
  if (!(row.netCollection > 0) || row.commission === 0) return "";
  const base = isXrayProcedure(row.procedure)
    ? row.netCollection
    : commissionBase(row.netCollection, { procedureName: row.procedure, vatType: row.vatType });
  return `${round2((row.commission / base) * 100)}%`;
}

export function commissionFileName(from: string, to: string): string {
  return from === to
    ? `ADT_Commission_${from}`
    : `ADT_Commission_${from}_to_${to}`;
}

export const COMMISSION_HEADERS = [
  "Date",
  "Visit ID",
  "Patient Name",
  "Dentist",
  "Branch",
  "Procedure",
  "Payment Type",
  "Net Collection",
  "Commission",
  "Rate",
  "Note",
] as const;

/** "October 3, 2026" or "October 1, 2026 – October 31, 2026". */
export function formatSheetDateRange(from: string, to: string): string {
  return from === to
    ? formatSheetDate(from, true)
    : `${formatSheetDate(from, true)} – ${formatSheetDate(to, true)}`;
}

function periodLabel(report: CommissionReport): string {
  return formatSheetDateRange(report.from, report.to);
}

/** Detail sheet: lines grouped by dentist, each group followed by its
 * subtotal, then the grand total. */
export function buildCommissionDetailSheet(
  report: CommissionReport,
): SheetInput {
  const rows: Cell[][] = [];
  const boldRows: number[] = [];
  const push = (row: Cell[], bold = false) => {
    if (bold) boldRows.push(rows.length);
    rows.push(row);
  };

  push(
    [`DENTIST COMMISSION REPORT`, "", "", periodLabel(report), report.branchName, report.dentistLabel],
    true,
  );
  push([]);
  push([...COMMISSION_HEADERS], true);

  const { totals } = summarizeCommission(report.rows);
  const detailLine = (row: CommissionRow): Cell[] => [
    formatSheetDate(row.date),
    row.visitId,
    row.patientName,
    row.dentist,
    row.branchName,
    row.procedure,
    row.paymentType,
    row.netCollection,
    row.commission,
    rateText(row),
    row.note ?? "",
  ];
  if (report.sort === "dentist") {
    // Ordered by dentist: each dentist's lines, then their subtotal.
    const order: string[] = [];
    for (const row of report.rows) {
      if (!order.includes(row.dentist)) order.push(row.dentist);
    }
    const { perDentist } = summarizeCommission(report.rows);
    for (const name of order) {
      const group = perDentist.find((item) => item.dentist === name);
      for (const row of report.rows.filter((r) => r.dentist === name)) {
        push(detailLine(row));
      }
      if (group) {
        push(
          [`Total — ${group.dentist}`, "", "", "", "", "", "", group.netCollection, group.commission],
          true,
        );
        push([]);
      }
    }
  } else {
    // Any other order: one list in exactly the order chosen. The Summary
    // sheet holds the per-dentist totals.
    for (const row of report.rows) push(detailLine(row));
    push([]);
  }
  if (report.rows.length === 0) {
    push(["No procedures for this period."]);
  } else {
    push(["Grand total", "", "", "", "", "", "", totals.netCollection, totals.commission], true);
  }
  return {
    name: "Detail",
    rows,
    boldRows,
    columnWidths: [16, 18, 26, 18, 16, 36, 22, 15, 14, 12, 42],
  };
}

/** Summary sheet: one line per dentist. */
export function buildCommissionSummarySheet(
  report: CommissionReport,
): SheetInput {
  const { perDentist, totals } = summarizeCommission(report.rows);
  const rows: Cell[][] = [
    [`DENTIST COMMISSION SUMMARY`, periodLabel(report), report.branchName],
    [],
    ["Dentist", "Procedures", "Net Collection", "Commission", "Lines with no commission"],
    ...perDentist.map((item) => [
      item.dentist,
      item.lines,
      item.netCollection,
      item.commission,
      item.linesWithoutCommission,
    ]),
    [],
    ["Total", totals.lines, totals.netCollection, totals.commission],
  ];
  return {
    name: "Summary",
    rows,
    boldRows: [0, 2, rows.length - 1],
    columnWidths: [28, 14, 16, 14, 26],
  };
}

/** CSV rows: the detail lines first, then the per-dentist summary. */
export function buildCommissionCsvRows(report: CommissionReport): Cell[][] {
  return [
    ...buildCommissionDetailSheet(report).rows,
    [],
    ...buildCommissionSummarySheet(report).rows,
  ];
}


export type CommissionFilters = {
  from: string;
  to: string;
  branchId: string | null;
  dentistUserId: string | null;
  branchName: string;
  dentistLabel: string;
  sort: CommissionSortKey;
  dir: CommissionSortDir;
  /** Search words ("" = none): see `filterCommissionRows`. */
  q: string;
};

/**
 * The lines matching a search: every word typed must appear in the line's
 * patient, visit ID, dentist, branch, procedure, payment type, rate or note
 * (any capitals). "laborte avega" finds Laborte's Avega lines.
 */
export function filterCommissionRows(
  rows: CommissionRow[],
  q: string,
): CommissionRow[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return rows;
  return rows.filter((row) => {
    const text = [
      row.patientName,
      row.visitId,
      row.dentist,
      row.branchName,
      row.procedure,
      row.paymentType,
      rateText(row),
      row.note ?? "",
    ]
      .join(" ")
      .toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/**
 * Reads the filters from a page or download link. A bad or missing date
 * falls back to this month so far; "from" is never after "to"; an unknown
 * branch or dentist means "all".
 */
export function parseCommissionFilters(
  raw: {
    from?: string | null;
    to?: string | null;
    branch?: string | null;
    dentist?: string | null;
    sort?: string | null;
    dir?: string | null;
    q?: string | null;
  },
  context: {
    today: string;
    branches: Array<{ id: string; name: string }>;
    dentists: Array<{ id: string; name: string }>;
  },
): CommissionFilters {
  const monthStart = `${context.today.slice(0, 8)}01`;
  let from = isValidIsoDate(raw.from) ? raw.from : monthStart;
  let to = isValidIsoDate(raw.to) ? raw.to : context.today;
  if (from > to) [from, to] = [to, from];
  const branch = context.branches.find((item) => item.id === raw.branch);
  const dentist = context.dentists.find((item) => item.id === raw.dentist);
  return {
    from,
    to,
    branchId: branch?.id ?? null,
    dentistUserId: dentist?.id ?? null,
    branchName: branch?.name ?? "All branches",
    dentistLabel: dentist?.name ?? "All dentists",
    sort:
      COMMISSION_SORT_KEYS.find((key) => key === raw.sort) ??
      DEFAULT_COMMISSION_SORT,
    dir: raw.dir === "desc" ? "desc" : DEFAULT_COMMISSION_DIR,
    q: (raw.q ?? "").trim().slice(0, 100),
  };
}
