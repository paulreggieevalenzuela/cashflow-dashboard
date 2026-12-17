import { softDeleteLine } from "@/lib/db/deleted-items";
import { randomInt } from "node:crypto";
import { and, asc, desc, eq, gte, ilike, inArray, isNotNull, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { db } from "@/lib/db/client";
import {
  hqChecksReady,
  transactionChecksReady,
  visitHasCheckSql,
  visitHasHqCheckSql,
} from "@/lib/db/transaction-checks";
import { getBranchById } from "@/lib/db/branches";
import { getCommissionRateMap } from "@/lib/db/commission-rates";
import { getDentistTierMap, getTierRateMap } from "@/lib/db/commission-tiers";
import { findDentistUserByName } from "@/lib/db/dentists";
import { findProcedureByName, getProcedureVatMap } from "@/lib/db/procedures";
import {
  dentistCommissionRates,
  payments,
  transactions,
  users,
  type NewTransactionRow,
  type TransactionRow,
} from "@/lib/db/schema";
import { round2 } from "@/lib/cashflow/pricing";
import { commissionForLine } from "@/lib/cashflow/commission-calc";
import { CHECK_IN_PLACEHOLDER } from "@/lib/cashflow/visit-status";
import {
  branchCode,
  randomCode,
  transactionNumberPrefix,
} from "@/lib/cashflow/transaction-number";
import type { CashflowTransaction } from "@/lib/cashflow/schema";
import type {
  TransactionSortKey,
  TransactionsQueryParams,
} from "@/lib/cashflow/transactions-query";

/**
 * `numeric` columns round-trip as strings through the Postgres driver (see
 * the note in schema.ts) but the rest of the app works with JS numbers, per
 * `CashflowTransactionSchema`. These two helpers are the only place that
 * conversion happens.
 */
export function toAppTransaction(row: TransactionRow): CashflowTransaction {
  return {
    ...row,
    amountPaid: Number(row.amountPaid),
    vatExclusive: Number(row.vatExclusive),
    vatAmount: Number(row.vatAmount),
    merchantFee: Number(row.merchantFee),
    withholdingTax: Number(row.withholdingTax),
    netCollection: Number(row.netCollection),
    commissionAmount:
      row.commissionAmount === null ? undefined : Number(row.commissionAmount),
    transferCommissionAmount:
      row.transferCommissionAmount === null
        ? undefined
        : Number(row.transferCommissionAmount),
    listPrice: Number(row.listPrice),
    discountValue: Number(row.discountValue),
    discountAmount: Number(row.discountAmount),
    unitPrice: Number(row.unitPrice),
  };
}

/**
 * One visit = one transaction. A visit with several procedures is stored as
 * several rows (one per procedure) that share an invoice; this expression
 * is the same for all of them, so grouping or counting by it treats the
 * visit as a single transaction. Old rows with no invoice count as one each.
 */
const visitKey = sql<string>`coalesce(${transactions.invoiceId}::text, ${transactions.id}::text)`;
const visitCount = sql<number>`count(distinct ${visitKey})::int`;

function toDbRow(transaction: CashflowTransaction): NewTransactionRow {
  return {
    ...transaction,
    amountPaid: transaction.amountPaid.toString(),
    vatExclusive: transaction.vatExclusive.toString(),
    vatAmount: transaction.vatAmount.toString(),
    merchantFee: transaction.merchantFee.toString(),
    withholdingTax: transaction.withholdingTax.toString(),
    netCollection: transaction.netCollection.toString(),
    commissionAmount: transaction.commissionAmount?.toString(),
    transferCommissionAmount: transaction.transferCommissionAmount?.toString(),
    listPrice: transaction.listPrice?.toString(),
    discountValue: transaction.discountValue?.toString(),
    discountAmount: transaction.discountAmount?.toString(),
    unitPrice: transaction.unitPrice?.toString(),
  };
}

export async function listTransactions(): Promise<CashflowTransaction[]> {
  const rows = await db
    .select()
    .from(transactions)
    .orderBy(asc(transactions.date));
  return rows.map(toAppTransaction);
}

export type TransactionsPage = {
  rows: CashflowTransaction[];
  total: number;
};

/**
 * Paginated variant of `listTransactions`, for the transactions table.
 * `listTransactions` (all rows) is kept as-is for the dashboard, which needs
 * the full dataset to compute totals/trends.
 *
 * Ordered the same way as `listTransactions` (`date` ascending), with
 * `createdAt` as a tiebreaker — LIMIT/OFFSET pagination needs a fully
 * deterministic order, otherwise rows with the same date could shift
 * between pages. This covers every row in the table the same way
 * regardless of how it got there (manual entry, CSV import, or any future
 * API) — there's only one `transactions` table, so pagination is agnostic
 * to the source.
 */
export type TransactionsPageQuery = Pick<
  TransactionsQueryParams,
  "q" | "type" | "payment" | "dentist" | "branch" | "from" | "to" | "checked" | "sort" | "dir"
> & {
  limit: number;
  offset: number;
};

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The filters of the Transactions list (no paging or sorting). */
export type TransactionsFilter = Omit<
  TransactionsPageQuery,
  "limit" | "offset" | "sort" | "dir"
>;

/** The list's filters as one WHERE condition (undefined = everything). */
async function transactionsWhere({
  q,
  type,
  payment,
  dentist,
  branch,
  from,
  to,
  checked,
}: TransactionsFilter): Promise<SQL | undefined> {
  const conditions: (SQL | undefined)[] = [];

  const search = q?.trim();
  if (search) {
    const term = `%${search}%`;
    conditions.push(
      or(
        ilike(transactions.patientName, term),
        ilike(transactions.dentist, term),
        ilike(transactions.procedure, term),
        ilike(transactions.invoiceNumber, term),
        ilike(transactions.paymentType, term),
      ),
    );
  }
  if (type) conditions.push(eq(transactions.transactionType, type));
  if (payment) conditions.push(eq(transactions.paymentType, payment));
  if (dentist) conditions.push(eq(transactions.dentist, dentist));
  // A branch id, or "none" for visits saved without a branch. Anything else
  // (a hand-edited address) is ignored rather than sent to the database as a
  // malformed id.
  if (branch === "none") {
    conditions.push(isNull(transactions.branchId));
  } else if (branch && UUID_PATTERN.test(branch)) {
    conditions.push(eq(transactions.branchId, branch));
  }
  if (from) conditions.push(gte(transactions.date, from));
  if (to) conditions.push(lte(transactions.date, to));
  // The daily check: visits with a ticked line, or without. Skipped while the
  // checks table is missing (the SQL script wasn't run yet).
  if (checked && (await transactionChecksReady())) {
    const ticked = visitHasCheckSql();
    if (checked === "yes") {
      conditions.push(ticked);
    } else if (checked === "no") {
      conditions.push(sql`not ${ticked}`);
    } else if (await hqChecksReady()) {
      // Headquarters: waiting for it ("hq") or already given ("approved").
      const approved = visitHasHqCheckSql();
      conditions.push(
        checked === "approved" ? approved : sql`${ticked} and not ${approved}`,
      );
    }
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

export async function listTransactionsPage({
  limit,
  offset,
  sort = "date",
  dir = "desc",
  ...filter
}: TransactionsPageQuery): Promise<TransactionsPage> {
  const whereClause = await transactionsWhere(filter);

  const orderFn = dir === "desc" ? desc : asc;

  // The table lists VISITS, not procedure rows: group the matching rows by
  // visit, sort/paginate those groups, then load every procedure row of the
  // visits on this page so each visit shows as ONE row.
  const groupSort = {
    date: sql`max(${transactions.date})`,
    patientName: sql`max(${transactions.patientName})`,
    dentist: sql`max(${transactions.dentist})`,
    amountPaid: sql`sum(${transactions.amountPaid})`,
    netCollection: sql`sum(${transactions.netCollection})`,
  } as const satisfies Record<TransactionSortKey, unknown>;
  const latestDate = sql`max(${transactions.date})`;
  const latestCreated = sql`max(${transactions.createdAt})`;
  const sortExpr = groupSort[sort] ?? groupSort.date;
  const orderBy =
    sort === "date"
      ? [orderFn(latestDate), orderFn(latestCreated), asc(visitKey)]
      : [orderFn(sortExpr), asc(latestDate), asc(latestCreated), asc(visitKey)];

  const [groups, totalResult] = await Promise.all([
    db
      .select({ key: visitKey })
      .from(transactions)
      .where(whereClause)
      .groupBy(visitKey)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
    db.select({ count: visitCount }).from(transactions).where(whereClause),
  ]);

  const keys = groups.map((group) => group.key);
  if (keys.length === 0) {
    return { rows: [], total: totalResult[0]?.count ?? 0 };
  }

  const lineRows = await db
    .select()
    .from(transactions)
    .where(
      sql`${visitKey} in (${sql.join(
        keys.map((key) => sql`${key}`),
        sql`, `,
      )})`,
    )
    .orderBy(asc(transactions.lineNumber), asc(transactions.createdAt));

  const byVisit = new Map<string, CashflowTransaction[]>();
  for (const row of lineRows) {
    const key = row.invoiceId ?? row.id;
    const list = byVisit.get(key) ?? [];
    list.push(toAppTransaction(row));
    byVisit.set(key, list);
  }

  const rows = keys.flatMap((key) => {
    const lines = byVisit.get(key);
    return lines && lines.length > 0 ? [combineVisitLines(lines)] : [];
  });

  return { rows, total: totalResult[0]?.count ?? 0 };
}

/** Money totals of the visits the Transactions list shows (all pages). */
export type TransactionsTotals = {
  visits: number;
  /** What the visits were billed: every procedure line, after discounts. */
  billed: number;
  /** Payments recorded on those visits so far (whenever they were paid). */
  collected: number;
  /** Still to be paid on those visits. */
  balance: number;
};

/**
 * Billed, collected and balance for every visit matching the list's filters
 * (not only the page shown). A visit counts whole: all its procedure lines
 * and all its payments, even when a search matched only one line. Old
 * imported lines without a visit record were saved as paid, so they count
 * as collected.
 */
export async function getTransactionsTotals(
  filter: TransactionsFilter,
): Promise<TransactionsTotals> {
  const whereClause = await transactionsWhere(filter);
  const matched = db
    .selectDistinct({ key: sql<string>`${visitKey}`.as("matched_key") })
    .from(transactions)
    .where(whereClause);
  const perVisit = db
    .select({
      invoiceId: sql<string | null>`max(${transactions.invoiceId}::text)`.as("pv_invoice"),
      due: sql<string>`coalesce(sum(${transactions.amountPaid}), 0)`.as("pv_due"),
    })
    .from(transactions)
    .where(inArray(visitKey, matched))
    .groupBy(visitKey)
    .as("per_visit");
  const paid = db
    .select({
      invoiceId: sql<string>`${payments.invoiceId}::text`.as("paid_invoice"),
      amount: sql<string>`coalesce(sum(${payments.amount}), 0)`.as("paid_amount"),
    })
    .from(payments)
    .where(
      inArray(
        payments.invoiceId,
        db
          .selectDistinct({ id: transactions.invoiceId })
          .from(transactions)
          .where(and(whereClause, isNotNull(transactions.invoiceId))),
      ),
    )
    .groupBy(payments.invoiceId)
    .as("paid");
  const collectedOf = sql`case when ${perVisit.invoiceId} is null then ${perVisit.due} else coalesce(${paid.amount}, 0) end`;
  const [row] = await db
    .select({
      visits: sql<number>`count(*)::int`,
      billed: sql<string>`coalesce(sum(${perVisit.due}), 0)`,
      collected: sql<string>`coalesce(sum(${collectedOf}), 0)`,
      balance: sql<string>`coalesce(sum(greatest(${perVisit.due} - ${collectedOf}, 0)), 0)`,
    })
    .from(perVisit)
    .leftJoin(paid, eq(paid.invoiceId, perVisit.invoiceId));
  return {
    visits: row?.visits ?? 0,
    billed: round2(Number(row?.billed ?? 0)),
    collected: round2(Number(row?.collected ?? 0)),
    balance: round2(Number(row?.balance ?? 0)),
  };
}

/**
 * Collapses a visit's procedure rows into the single row the transactions
 * table shows: the first row's identity, the procedures joined together and
 * the money added up. Edit / remove / detail all work on the whole visit
 * (through its invoice), so nothing else needs the separate rows.
 */
function combineVisitLines(lines: CashflowTransaction[]): CashflowTransaction {
  const [first, ...rest] = lines;
  if (rest.length === 0) {
    return first;
  }
  const sum = (pick: (line: CashflowTransaction) => number) =>
    round2(lines.reduce((total, line) => total + pick(line), 0));
  return {
    ...first,
    procedure: lines.map((line) => line.procedure).join(" + "),
    amountPaid: sum((line) => line.amountPaid),
    vatExclusive: sum((line) => line.vatExclusive),
    vatAmount: sum((line) => line.vatAmount),
    merchantFee: sum((line) => line.merchantFee),
    withholdingTax: sum((line) => line.withholdingTax),
    netCollection: sum((line) => line.netCollection),
  };
}

export async function getTransactionById(
  id: string,
): Promise<CashflowTransaction | undefined> {
  const [row] = await db
    .select()
    .from(transactions)
    .where(eq(transactions.id, id))
    .limit(1);
  return row ? toAppTransaction(row) : undefined;
}

/**
 * Resolves `dentistUserId` and `procedureId` for a batch of transactions,
 * and the commission each row earns from whatever rate is currently set
 * for its (dentist, procedure) pair.
 *
 * Batched by *distinct* dentist/procedure name rather than once per row —
 * a CSV import might have hundreds of rows but only a handful of distinct
 * dentists and procedures, so this keeps the number of DB round trips
 * proportional to the variety in the data, not its size.
 */
async function resolveCommissionLinks(rows: CashflowTransaction[]) {
  const distinctDentistNames = [
    ...new Set(
      rows
        .flatMap((row) => [row.dentist?.trim(), row.transferDentist?.trim()])
        .filter((name): name is string => Boolean(name)),
    ),
  ];
  // A line that already carries its procedure link keeps it (the name on
  // the line may be an older spelling if the procedure was renamed); only
  // lines without one are matched by name.
  const distinctProcedureNames = [
    ...new Set(
      rows
        .filter((row) => !row.procedureId)
        .map((row) => row.procedure.trim())
        .filter(Boolean),
    ),
  ];

  const [
    dentistMatches,
    procedureMatches,
    rateMap,
    tierRateMap,
    dentistTierMap,
    procedureVatMap,
  ] = await Promise.all([
    Promise.all(
      distinctDentistNames.map((name) => findDentistUserByName(name)),
    ),
    Promise.all(
      distinctProcedureNames.map((name) => findProcedureByName(name)),
    ),
    getCommissionRateMap(),
    getTierRateMap(),
    getDentistTierMap(),
    getProcedureVatMap(),
  ]);

  const dentistIdByName = new Map<string, string>();
  distinctDentistNames.forEach((name, index) => {
    const match = dentistMatches[index];
    if (match) {
      dentistIdByName.set(name.toLowerCase(), match.id);
    }
  });

  const procedureIdByName = new Map<string, string>();
  distinctProcedureNames.forEach((name, index) => {
    const match = procedureMatches[index];
    if (match) {
      procedureIdByName.set(name.toLowerCase(), match.id);
    }
  });

  const maps = {
    individual: rateMap,
    tier: tierRateMap,
    dentistTier: dentistTierMap,
    procedureVat: procedureVatMap,
  };

  return rows.map((row) => {
    const dentistUserId =
      dentistIdByName.get((row.dentist ?? "").trim().toLowerCase()) ?? null;
    const procedureId =
      row.procedureId ??
      procedureIdByName.get(row.procedure.trim().toLowerCase()) ??
      null;

    // A transferred patient: the commission is worked out at the MAIN
    // dentist's rate; half stays with them and half goes to the dentist the
    // patient was transferred to (who must be a different, known dentist).
    const transferName = (row.transferDentist ?? "").trim();
    const transferDentistUserId = transferName
      ? (dentistIdByName.get(transferName.toLowerCase()) ?? null)
      : null;

    // The rules (base, VAT, HMO, tier vs own rate) live in commissionForLine,
    // shared with the recalculation after a rate change.
    const result = commissionForLine(
      {
        dentistUserId,
        procedureId,
        procedure: row.procedure,
        paymentType: row.paymentType,
        amountPaid: row.amountPaid,
        vatType: row.vatType,
        discountReason: row.discountReason,
        withholdingTax: row.withholdingTax,
        transferDentistUserId,
      },
      maps,
    );

    return {
      dentistUserId,
      procedureId,
      commissionAmount: result.main,
      transferDentist: result.transferred ? transferName : "",
      transferDentistUserId: result.transferred ? transferDentistUserId : null,
      transferCommissionAmount: result.transfer,
    };
  });
}

/**
 * Inserts new transactions, or updates them in place when their id already
 * exists (e.g. re-importing an overlapping CSV export, or re-adding a
 * manually-entered row with the same id). `createdAt` is left untouched on
 * conflict so the original insert time is preserved; every other column
 * (including the commission link/amount, in case a rate or account changed
 * since the last save) is set to whatever value was being inserted
 * (`excluded.<column>`), the standard Postgres upsert idiom.
 */
// The neon-http driver sends each query as a single HTTP request; a
// one-shot insert of thousands of rows (e.g. backfilling every existing
// transaction) can exceed its request size limit and fail with an opaque
// "Database request failed" (no Postgres error code — it never reaches
// Postgres). Chunking keeps every request well under that ceiling and has
// no effect on correctness, since each chunk is its own complete upsert.
const UPSERT_CHUNK_SIZE = 200;

export async function upsertTransactions(
  rows: CashflowTransaction[],
): Promise<void> {
  if (rows.length === 0) {
    return;
  }

  const links = await resolveCommissionLinks(rows);

  const values = rows.map((row, index) => ({
    ...toDbRow(row),
    dentistUserId: links[index].dentistUserId,
    procedureId: links[index].procedureId,
    commissionAmount: links[index].commissionAmount.toString(),
    transferDentist: links[index].transferDentist,
    transferDentistUserId: links[index].transferDentistUserId,
    transferCommissionAmount: links[index].transferCommissionAmount.toString(),
  }));

  for (let i = 0; i < values.length; i += UPSERT_CHUNK_SIZE) {
    const chunk = values.slice(i, i + UPSERT_CHUNK_SIZE);
    await db
      .insert(transactions)
      .values(chunk)
      .onConflictDoUpdate({
        target: transactions.id,
        set: {
          date: sql`excluded.date`,
          visitId: sql`excluded.visit_id`,
          patientName: sql`excluded.patient_name`,
          transactionType: sql`excluded.transaction_type`,
          visitType: sql`excluded.visit_type`,
          dentist: sql`excluded.dentist`,
          dentistUserId: sql`excluded.dentist_user_id`,
          procedure: sql`excluded.procedure`,
          procedureId: sql`excluded.procedure_id`,
          paymentType: sql`excluded.payment_type`,
          amountPaid: sql`excluded.amount_paid`,
          vatExclusive: sql`excluded.vat_exclusive`,
          vatAmount: sql`excluded.vat_amount`,
          month: sql`excluded.month`,
          year: sql`excluded.year`,
          invoiceNumber: sql`excluded.invoice_number`,
          loaNumber: sql`excluded.loa_number`,
          remarks: sql`excluded.remarks`,
          merchantFee: sql`excluded.merchant_fee`,
          withholdingTax: sql`excluded.withholding_tax`,
          netCollection: sql`excluded.net_collection`,
          commissionAmount: sql`excluded.commission_amount`,
          transferDentist: sql`excluded.transfer_dentist`,
          transferDentistUserId: sql`excluded.transfer_dentist_user_id`,
          transferCommissionAmount: sql`excluded.transfer_commission_amount`,
          branchId: sql`excluded.branch_id`,
          createdByUserId: sql`excluded.created_by_user_id`,
          transactionNumber: sql`excluded.transaction_number`,
          // Never unlink a line from its invoice or patient just because a
          // later save didn't carry the link.
          invoiceId: sql`coalesce(excluded.invoice_id, ${transactions.invoiceId})`,
          patientId: sql`coalesce(excluded.patient_id, ${transactions.patientId})`,
          lineNumber: sql`excluded.line_number`,
          listPrice: sql`excluded.list_price`,
          discountMode: sql`excluded.discount_mode`,
          discountValue: sql`excluded.discount_value`,
          discountAmount: sql`excluded.discount_amount`,
          discountReason: sql`excluded.discount_reason`,
          vatType: sql`excluded.vat_type`,
          quantity: sql`excluded.quantity`,
          unitPrice: sql`excluded.unit_price`,
          teeth: sql`excluded.teeth`,
          discountTypeId: sql`excluded.discount_type_id`,
        },
      });
  }
}

/**
 * Generates human-facing transaction numbers in
 * "MMDDYYHHMM-BRANCH-XXXXX" format (e.g. "1021261430-MAR-K7M3Q"): the date
 * and 24-hour time the transaction is *recorded* in clinic time, the
 * branch's code and a random 5-character code (30 possible characters,
 * about 24 million codes per branch per minute). This is the invoice-facing
 * reference number shown to patients; it is distinct from the internal `id`
 * (the upsert key) and the free-text `invoiceNumber` CSV field.
 *
 * Only transactions created through the app call this — bulk CSV import of
 * historical data leaves `transactionNumber` null, since those rows
 * weren't "recorded" on the date they occurred and backfilling a number
 * for them would be misleading.
 *
 * Why random: counting (or "highest + 1") repeated a number whenever a visit
 * was deleted or two saves ran together. A random code needs no counting.
 * Safeguards on top: no two numbers in one batch are equal, and every
 * candidate is checked against the table before it is handed out (a clash is
 * re-rolled), so a repeat would need the same code to be drawn twice in the
 * same instant on top of that.
 */
export async function generateTransactionNumbers(
  count: number,
  recordDate: Date = new Date(),
  branchId: string | null = null,
): Promise<string[]> {
  const branch = branchId ? await getBranchById(branchId) : undefined;
  const prefix = `${transactionNumberPrefix(recordDate)}-${branchCode(branch?.name)}`;
  const chosen = new Set<string>();

  for (let attempt = 0; attempt < 10 && chosen.size < count; attempt += 1) {
    const candidates = new Set<string>();
    while (chosen.size + candidates.size < count) {
      const candidate = `${prefix}-${randomCode(randomInt)}`;
      if (!chosen.has(candidate)) candidates.add(candidate);
    }
    const taken = await db
      .select({ number: transactions.transactionNumber })
      .from(transactions)
      .where(inArray(transactions.transactionNumber, [...candidates]));
    const takenSet = new Set(taken.map((row) => row.number));
    for (const candidate of candidates) {
      if (!takenSet.has(candidate)) chosen.add(candidate);
    }
  }

  if (chosen.size < count) {
    // Practically impossible; fail loudly rather than issue a repeat.
    throw new Error("Could not generate a unique transaction number.");
  }
  return [...chosen];
}

/** One number, for callers that only ever record a single row. A visit
 * with several procedure lines asks for all its numbers at once with
 * `generateTransactionNumbers` so they stay distinct. */
export async function generateTransactionNumber(
  recordDate: Date = new Date(),
  branchId: string | null = null,
): Promise<string> {
  const [number] = await generateTransactionNumbers(1, recordDate, branchId);
  return number;
}

/**
 * Generates the next Visit ID for a given visit date, in "YYYYMMDD-###"
 * format (e.g. "20260921-001") — a same-day running sequence keyed off the
 * `date` the visit actually happened on (unlike `generateTransactionNumber`,
 * which is keyed off the date the transaction was *recorded*). Used by the
 * manual "Add transaction" form, which no longer collects a Visit ID from
 * staff at all.
 *
 * Implemented as a count of distinct same-day Visit IDs (a visit with
 * several procedure lines shares one), same tradeoff as
 * `generateTransactionNumber` — fine at this clinic's volume, revisit with
 * a real sequence if that ever changes.
 */
export async function generateVisitId(visitDate: string): Promise<string> {
  const prefix = visitDate.replaceAll("-", "");

  // Highest sequence used that day (not the count, which drops when a visit
  // is removed and would repeat an ID still in use).
  const [row] = await db
    .select({
      highest: sql<number>`coalesce(max((substring(${transactions.visitId} from '-([0-9]+)$'))::int), 0)::int`,
    })
    .from(transactions)
    .where(sql`${transactions.visitId} ~ ${`^${prefix}-[0-9]+$`}`);

  const nextSeq = (row?.highest ?? 0) + 1;
  return `${prefix}-${String(nextSeq).padStart(3, "0")}`;
}

/**
 * Removes one procedure line. It is kept in Deleted items; when it was the
 * visit's last line the whole visit (with its payments and files) is kept.
 */
export async function deleteTransaction(
  id: string,
  actor: { userId: string | null; name: string },
): Promise<void> {
  await softDeleteLine(id, actor);
}

export type DentistSalesRow = {
  dentistUserId: string;
  dentistName: string;
  /**
   * What was COLLECTED for this dentist's procedures (payments received,
   * shared over the visit's lines by price), not what was billed. Named
   * netCollection for the screens that show it.
   */
  netCollection: number;
  commissionAmount: number;
  transactionCount: number;
};

/** Money collected for one dentist, procedure, patient and month. */
type CollectedRow = {
  dentistUserId: string | null;
  procedure: string;
  patientName: string;
  /** "YYYY-MM": the month the money was received (Manila). */
  ym: string;
  collected: number;
};

/**
 * Money actually received for procedure lines (clinic, December 2026): a
 * ₱30,000 Ortho Balance paid ₱1,000 a month counts ₱1,000 in each month
 * it is paid, not ₱30,000 when it was billed. Each payment is shared over
 * its visit's lines by their price (a visit has one dentist, so it all goes
 * to them) and counted in the month it was paid. Old imported lines with no
 * visit record were saved as paid: they count in full on their own date.
 */
async function getCollectedRows(filter: {
  dentistUserId?: string;
}): Promise<CollectedRow[]> {
  const visitTotals = db
    .select({
      invoiceId: transactions.invoiceId,
      total: sql<string>`sum(${transactions.amountPaid})`.as("visit_total"),
    })
    .from(transactions)
    .where(isNotNull(transactions.invoiceId))
    .groupBy(transactions.invoiceId)
    .as("visit_totals");
  const dentistFilter = filter.dentistUserId
    ? eq(transactions.dentistUserId, filter.dentistUserId)
    : isNotNull(transactions.dentistUserId);
  const paidMonth = sql<string>`to_char(${payments.paidAt} at time zone 'Asia/Manila', 'YYYY-MM')`;
  const [fromPayments, legacy] = await Promise.all([
    db
      .select({
        dentistUserId: transactions.dentistUserId,
        procedure: transactions.procedure,
        patientName: transactions.patientName,
        ym: paidMonth,
        collected: sql<string>`coalesce(sum(${payments.amount} * ${transactions.amountPaid} / nullif(${visitTotals.total}, 0)), 0)`,
      })
      .from(payments)
      .innerJoin(transactions, eq(transactions.invoiceId, payments.invoiceId))
      .innerJoin(visitTotals, eq(visitTotals.invoiceId, transactions.invoiceId))
      .where(dentistFilter)
      .groupBy(
        transactions.dentistUserId,
        transactions.procedure,
        transactions.patientName,
        paidMonth,
      ),
    db
      .select({
        dentistUserId: transactions.dentistUserId,
        procedure: transactions.procedure,
        patientName: transactions.patientName,
        ym: sql<string>`substring(${transactions.date}, 1, 7)`,
        collected: sql<string>`coalesce(sum(${transactions.amountPaid}), 0)`,
      })
      .from(transactions)
      .where(and(dentistFilter, isNull(transactions.invoiceId)))
      .groupBy(
        transactions.dentistUserId,
        transactions.procedure,
        transactions.patientName,
        sql`substring(${transactions.date}, 1, 7)`,
      ),
  ]);
  return [...fromPayments, ...legacy].map((row) => ({
    dentistUserId: row.dentistUserId,
    procedure: row.procedure,
    patientName: row.patientName,
    ym: row.ym,
    collected: Number(row.collected),
  }));
}

/** Adds up collected money by a key. */
function sumCollected(
  rows: CollectedRow[],
  keyOf: (row: CollectedRow) => string,
): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const key = keyOf(row);
    totals.set(key, (totals.get(key) ?? 0) + row.collected);
  }
  for (const [key, value] of totals) totals.set(key, round2(value));
  return totals;
}

/** "2026-07" -> the month, quarter ("2026-Q3") or year ("2026") it falls in. */
function periodOfMonth(ym: string, granularity: SalesPeriod): string {
  if (granularity === "year") return ym.slice(0, 4);
  if (granularity === "quarter") {
    return `${ym.slice(0, 4)}-Q${Math.ceil(Number(ym.slice(5, 7)) / 3)}`;
  }
  return ym;
}

/**
 * Ranks dentists by the money COLLECTED for their procedures (see
 * `getCollectedRows`): the basis for the "top sales" leaderboard on the
 * Performance page. Only counts transactions linked to a real dentist
 * account; unlinked rows (see `resolveCommissionLinks`) can't be
 * attributed to anyone and are excluded rather than guessed at.
 * Commission stays what was saved on each procedure (clinic decision,
 * 1 Dec 2026: on the billed price).
 */
export async function getDentistLeaderboard({
  from,
  to,
}: {
  from?: string;
  to?: string;
} = {}): Promise<DentistSalesRow[]> {
  const conditions = [sql`${transactions.dentistUserId} is not null`];
  if (from) conditions.push(sql`${transactions.date} >= ${from}`);
  if (to) conditions.push(sql`${transactions.date} <= ${to}`);

  // Sales stay with the main dentist of a visit (they are not split); the
  // commission column is what each dentist EARNED: their own commission on
  // visits where they are the main dentist, plus their half of every visit
  // they were transferred.
  const [rows, shared, collectedRows] = await Promise.all([
    db
      .select({
        dentistUserId: transactions.dentistUserId,
        dentistName: users.name,
        commissionAmount: sql<string>`coalesce(sum(${transactions.commissionAmount}), 0)`,
        transactionCount: visitCount,
      })
      .from(transactions)
      .innerJoin(users, eq(users.id, transactions.dentistUserId))
      .where(and(...conditions))
      .groupBy(transactions.dentistUserId, users.name),
    getTransferredCommissionByDentist({ from, to }),
    getCollectedRows({}),
  ]);
  const inRange = (ym: string) =>
    (!from || ym >= from.slice(0, 7)) && (!to || ym <= to.slice(0, 7));
  const collected = sumCollected(
    collectedRows.filter((row) => inRange(row.ym)),
    (row) => row.dentistUserId ?? "",
  );

  const result: DentistSalesRow[] = rows.map((row) => {
    const id = row.dentistUserId as string;
    const extra = shared.get(id);
    return {
      dentistUserId: id,
      dentistName: row.dentistName,
      netCollection: collected.get(id) ?? 0,
      commissionAmount: round2(Number(row.commissionAmount) + (extra?.amount ?? 0)),
      transactionCount: row.transactionCount,
    };
  });
  // A dentist who only received transferred patients in the period still
  // earned commission, so they are listed too (with no sales of their own).
  for (const [id, extra] of shared) {
    if (!result.some((row) => row.dentistUserId === id)) {
      result.push({
        dentistUserId: id,
        dentistName: extra.name,
        netCollection: 0,
        commissionAmount: round2(extra.amount),
        transactionCount: 0,
      });
    }
  }
  return result.sort((a, b) => b.netCollection - a.netCollection);
}

/**
 * What each dentist earned as the TRANSFERRED dentist (their half of a
 * transferred patient's commission) over an optional date range.
 */
async function getTransferredCommissionByDentist({
  from,
  to,
}: {
  from?: string;
  to?: string;
}): Promise<Map<string, { name: string; amount: number }>> {
  const conditions = [sql`${transactions.transferDentistUserId} is not null`];
  if (from) conditions.push(sql`${transactions.date} >= ${from}`);
  if (to) conditions.push(sql`${transactions.date} <= ${to}`);
  const rows = await db
    .select({
      id: transactions.transferDentistUserId,
      name: users.name,
      amount: sql<string>`coalesce(sum(${transactions.transferCommissionAmount}), 0)`,
    })
    .from(transactions)
    .innerJoin(users, eq(users.id, transactions.transferDentistUserId))
    .where(and(...conditions))
    .groupBy(transactions.transferDentistUserId, users.name);
  return new Map(
    rows.map((row) => [
      row.id as string,
      { name: row.name, amount: Number(row.amount) },
    ]),
  );
}

export type SalesPeriod = "month" | "quarter" | "year";

export type SalesPeriodRow = {
  /** e.g. "2026-07" (month), "2026-Q3" (quarter), "2026" (year). */
  periodLabel: string;
  /** Money collected in the period (by the date it was received). */
  netCollection: number;
  commissionAmount: number;
  transactionCount: number;
};

/**
 * Collected money, commission and visits by month, quarter or year, either
 * for one dentist (their own Performance view) or clinic-wide
 * (`dentistUserId` omitted). Collected counts in the period the money was
 * received; commission and visits in the period of the visit date.
 */
export async function getSalesByPeriod({
  dentistUserId,
  granularity,
}: {
  dentistUserId?: string;
  granularity: SalesPeriod;
}): Promise<SalesPeriodRow[]> {
  const periodExpr =
    granularity === "year"
      ? sql<string>`substring(${transactions.date}, 1, 4)`
      : granularity === "quarter"
        ? sql<string>`substring(${transactions.date}, 1, 4) || '-Q' || ceil(substring(${transactions.date}, 6, 2)::int / 3.0)::int`
        : sql<string>`substring(${transactions.date}, 1, 7)`;

  // For one dentist: their sales are the visits where they are the main
  // dentist, their commission also includes their half of transferred
  // patients. Clinic-wide, the commission is both halves.
  const whereClause = dentistUserId
    ? or(
        eq(transactions.dentistUserId, dentistUserId),
        eq(transactions.transferDentistUserId, dentistUserId),
      )
    : undefined;
  const isMain = dentistUserId
    ? sql`${transactions.dentistUserId} = ${dentistUserId}`
    : sql`true`;
  const earned = dentistUserId
    ? sql<string>`coalesce(sum(case when ${transactions.dentistUserId} = ${dentistUserId} then ${transactions.commissionAmount} else 0 end), 0) + coalesce(sum(case when ${transactions.transferDentistUserId} = ${dentistUserId} then ${transactions.transferCommissionAmount} else 0 end), 0)`
    : sql<string>`coalesce(sum(${transactions.commissionAmount} + ${transactions.transferCommissionAmount}), 0)`;

  const [rows, collectedRows] = await Promise.all([
    db
      .select({
        periodLabel: periodExpr,
        commissionAmount: earned,
        transactionCount: sql<number>`count(distinct case when ${isMain} then ${visitKey} end)::int`,
      })
      .from(transactions)
      .where(whereClause)
      .groupBy(periodExpr)
      .orderBy(periodExpr),
    getCollectedRows({ dentistUserId }),
  ]);
  const collected = sumCollected(collectedRows, (row) =>
    periodOfMonth(row.ym, granularity),
  );
  const byPeriod = new Map<string, SalesPeriodRow>();
  for (const row of rows) {
    byPeriod.set(row.periodLabel, {
      periodLabel: row.periodLabel,
      netCollection: collected.get(row.periodLabel) ?? 0,
      commissionAmount: Number(row.commissionAmount),
      transactionCount: row.transactionCount,
    });
  }
  // A month with payments for older visits, and no visit of its own.
  for (const [period, amount] of collected) {
    if (!byPeriod.has(period)) {
      byPeriod.set(period, {
        periodLabel: period,
        netCollection: amount,
        commissionAmount: 0,
        transactionCount: 0,
      });
    }
  }
  return [...byPeriod.values()].sort((a, b) =>
    a.periodLabel.localeCompare(b.periodLabel),
  );
}

export type DentistProcedureRow = {
  procedure: string;
  transactionCount: number;
  /** Money collected for this procedure. */
  netCollection: number;
  commissionAmount: number;
};

/**
 * Per-procedure breakdown for one dentist: how much was collected and how
 * much commission came from each kind of procedure. Grouped by the
 * free-text `procedure` column (not `procedureId`) so it still reflects
 * every transaction the dentist is linked to, even ones from before the
 * `procedures` table existed or whose name didn't resolve to a row.
 */
export async function getDentistProcedureBreakdown(
  dentistUserId: string,
): Promise<DentistProcedureRow[]> {
  const [rows, collectedRows] = await Promise.all([
    db
      .select({
        procedure: transactions.procedure,
        transactionCount: sql<number>`count(*)::int`,
        commissionAmount: sql<string>`coalesce(sum(case when ${transactions.dentistUserId} = ${dentistUserId} then ${transactions.commissionAmount} else 0 end), 0) + coalesce(sum(case when ${transactions.transferDentistUserId} = ${dentistUserId} then ${transactions.transferCommissionAmount} else 0 end), 0)`,
      })
      .from(transactions)
      .where(
        and(
          or(
            eq(transactions.dentistUserId, dentistUserId),
            eq(transactions.transferDentistUserId, dentistUserId),
          ),
          ne(transactions.procedure, CHECK_IN_PLACEHOLDER),
        ),
      )
      .groupBy(transactions.procedure),
    getCollectedRows({ dentistUserId }),
  ]);
  const collected = sumCollected(collectedRows, (row) => row.procedure);
  return rows
    .map((row) => ({
      procedure: row.procedure,
      transactionCount: row.transactionCount,
      netCollection: collected.get(row.procedure) ?? 0,
      commissionAmount: Number(row.commissionAmount),
    }))
    .sort((a, b) => b.netCollection - a.netCollection);
}

export type DentistPatientRow = {
  patientName: string;
  visitCount: number;
  /** Money collected from this patient for the dentist's procedures. */
  netCollection: number;
  lastVisitDate: string;
};

/**
 * Distinct patients seen by one dentist, most recent visit first. Grouped
 * by `patientName` (there's no separate patients table) — two patients who
 * happen to share an exact name will merge into one row here, a known
 * limitation rather than a bug, consistent with how the rest of the app
 * treats patient identity.
 */
export async function getDentistPatients(
  dentistUserId: string,
): Promise<DentistPatientRow[]> {
  const [rows, collectedRows] = await Promise.all([
    db
      .select({
        patientName: transactions.patientName,
        visitCount: sql<number>`count(*)::int`,
        lastVisitDate: sql<string>`max(${transactions.date})`,
      })
      .from(transactions)
      .where(
        or(
          eq(transactions.dentistUserId, dentistUserId),
          eq(transactions.transferDentistUserId, dentistUserId),
        ),
      )
      .groupBy(transactions.patientName)
      .orderBy(desc(sql`max(${transactions.date})`)),
    getCollectedRows({ dentistUserId }),
  ]);
  const collected = sumCollected(collectedRows, (row) => row.patientName);
  return rows.map((row) => ({
    patientName: row.patientName,
    visitCount: row.visitCount,
    netCollection: collected.get(row.patientName) ?? 0,
    lastVisitDate: row.lastVisitDate,
  }));
}

export type StaffBonusRow = {
  staffUserId: string;
  staffName: string;
  netCollection: number;
  bonusAmount: number;
  transactionCount: number;
};

/**
 * Ranks staff by bonus earned, mirroring `getDentistLeaderboard` but
 * attributed differently: a dentist's commission is linked at save time
 * (`transactions.dentistUserId`/`commissionAmount`, resolved in
 * `resolveCommissionLinks`), while a staff bonus is computed here, on the
 * fly, from whoever *recorded* the transaction (`createdByUserId`) joined
 * against the same `dentist_commission_rates` table (role-agnostic by
 * design — see that table's doc comment). Nothing is stored: a rate change
 * changes every past period's bonus total when recomputed, unlike
 * dentist commission which is frozen at save time. That's an accepted
 * difference for now rather than a bug to fix — bonus rates are expected
 * to be set once and rarely revisited.
 */
export async function getStaffBonusLeaderboard(): Promise<StaffBonusRow[]> {
  const rows = await db
    .select({
      staffUserId: transactions.createdByUserId,
      staffName: users.name,
      netCollection: sql<string>`coalesce(sum(${transactions.netCollection}), 0)`,
      bonusAmount: sql<string>`coalesce(sum(${transactions.netCollection} * ${dentistCommissionRates.ratePercent} / 100), 0)`,
      transactionCount: visitCount,
    })
    .from(transactions)
    .innerJoin(users, eq(users.id, transactions.createdByUserId))
    .innerJoin(
      dentistCommissionRates,
      and(
        eq(dentistCommissionRates.dentistUserId, transactions.createdByUserId),
        eq(dentistCommissionRates.procedureId, transactions.procedureId),
      ),
    )
    .groupBy(transactions.createdByUserId, users.name)
    .orderBy(
      desc(
        sql`sum(${transactions.netCollection} * ${dentistCommissionRates.ratePercent} / 100)`,
      ),
    );

  return rows.map((row) => ({
    staffUserId: row.staffUserId as string,
    staffName: row.staffName,
    netCollection: Number(row.netCollection),
    bonusAmount: Number(row.bonusAmount),
    transactionCount: row.transactionCount,
  }));
}

/**
 * One staff member's bonus, bucketed by month/quarter/year — the same
 * shape as `getSalesByPeriod` (reuses the `SalesBreakdown` component,
 * where "commission" reads as "bonus" for a staff user) but computed via
 * the join described on `getStaffBonusLeaderboard` rather than a stored
 * column.
 */
export async function getStaffBonusByPeriod({
  staffUserId,
  granularity,
}: {
  staffUserId: string;
  granularity: SalesPeriod;
}): Promise<SalesPeriodRow[]> {
  const periodExpr =
    granularity === "year"
      ? sql<string>`substring(${transactions.date}, 1, 4)`
      : granularity === "quarter"
        ? sql<string>`substring(${transactions.date}, 1, 4) || '-Q' || ceil(substring(${transactions.date}, 6, 2)::int / 3.0)::int`
        : sql<string>`substring(${transactions.date}, 1, 7)`;

  const rows = await db
    .select({
      periodLabel: periodExpr,
      netCollection: sql<string>`coalesce(sum(${transactions.netCollection}), 0)`,
      commissionAmount: sql<string>`coalesce(sum(${transactions.netCollection} * ${dentistCommissionRates.ratePercent} / 100), 0)`,
      transactionCount: visitCount,
    })
    .from(transactions)
    .innerJoin(
      dentistCommissionRates,
      and(
        eq(dentistCommissionRates.dentistUserId, transactions.createdByUserId),
        eq(dentistCommissionRates.procedureId, transactions.procedureId),
      ),
    )
    .where(eq(transactions.createdByUserId, staffUserId))
    .groupBy(periodExpr)
    .orderBy(periodExpr);

  return rows.map((row) => ({
    periodLabel: row.periodLabel,
    netCollection: Number(row.netCollection),
    commissionAmount: Number(row.commissionAmount),
    transactionCount: row.transactionCount,
  }));
}
