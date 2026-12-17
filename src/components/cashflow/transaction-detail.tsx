"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useConfirm } from "@/components/ui/confirm-dialog";
import { removeInvoiceAction } from "@/app/cashflow/actions";
import { AttachmentsPanel } from "@/components/cashflow/attachments-panel";
import { EditTransactionModal } from "@/components/cashflow/edit-transaction-modal";
import { PaymentsManager } from "@/components/cashflow/payments-manager";
import { AuditTrail } from "@/components/cashflow/audit-trail";
import { StatusHistory } from "@/components/cashflow/status-history";
import { LoaPendingBadge } from "@/components/cashflow/loa-pending-badge";
import { hasHmoPayment, isLoaMissing, isLoaPending } from "@/lib/cashflow/hmo";
import { VisitCheckBanner } from "@/components/cashflow/visit-check-banner";
import { StatusPill } from "@/components/cashflow/status-pill";
import { isVisitLocked, NO_CHECK, type VisitCheck } from "@/lib/cashflow/transaction-lock";
import { VisitStatusControl } from "@/components/cashflow/visit-status-control";
import {
  balanceDueOf,
  isCheckInPlaceholder,
  isLocked,
  isVisitStatus,
  visitReadinessIssue,
} from "@/lib/cashflow/visit-status";
import type { StatusHistoryEntry } from "@/lib/db/visit-status";
import type { AuditEntry } from "@/lib/cashflow/audit-types";
import {
  isStatutoryDiscount,
  round2,
  summarizeOr,
} from "@/lib/cashflow/pricing";
import { OrBreakdown, hasOrDetail } from "@/components/cashflow/or-breakdown";
import type { Branch } from "@/lib/db/branches";
import type { AttachmentInfo } from "@/lib/db/attachments";
import type { InvoiceDetail } from "@/lib/db/invoices";
import type { DiscountTypeOption } from "@/lib/db/discount-types";
import { maskId } from "@/lib/cashflow/mask";
import type { ProcedureOption } from "@/lib/db/procedures";

const currencyFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

export function TransactionDetail({
  detail,
  /** The line the user clicked in the table; the "Print invoice" link and
   * the page address use it (any line of the visit opens the whole visit). */
  openedLineId,
  canDelete = false,
  canEditCleared = false,
  dentistOptions,
  branches,
  procedures,
  discountTypes,
  canSeeIds = false,
  attachments,
  statusHistory = [],
  auditEntries,
  visitCheck = NO_CHECK,
  canVerify = false,
  canVerifyHq = false,
  hqReady = false,
  currentUserId = null,
  isSuperuser = false,
  canUnlock = false,
}: {
  detail: InvoiceDetail;
  openedLineId: string;
  canDelete?: boolean;
  /** Admins and staff can edit a Cleared visit; dentists cannot. */
  canEditCleared?: boolean;
  dentistOptions: string[];
  branches: Branch[];
  procedures: ProcedureOption[];
  discountTypes: DiscountTypeOption[];
  /** Admins see the PWD / Senior ID number in full; others see it masked. */
  canSeeIds?: boolean;
  /** Invoice photos and proofs of payment attached to this visit. */
  attachments: AttachmentInfo[];
  /** Every status change of this visit, oldest first. */
  statusHistory?: StatusHistoryEntry[];
  /** Admin only: who created and changed this visit. */
  auditEntries?: AuditEntry[];
  /** The daily check: how many lines are ticked, by whom and when. */
  visitCheck?: VisitCheck;
  /** May tick (check) visits. */
  canVerify?: boolean;
  canVerifyHq?: boolean;
  hqReady?: boolean;
  currentUserId?: string | null;
  /** The superuser is exempt from the HQ same-person rule. */
  isSuperuser?: boolean;
  /** May unlock a checked visit (the "Unlock checked transactions" privilege). */
  canUnlock?: boolean;
}) {
  const router = useRouter();
  const [isRemoving, setIsRemoving] = useState(false);
  const [confirm, confirmDialog] = useConfirm();
  const { invoice, lines, payments, totalDue } = detail;
  const first = lines[0];
  const status = isVisitStatus(invoice.status) ? invoice.status : "Cleared";
  const balanceDue = balanceDueOf(totalDue, detail.collected);
  const isHmo = hasHmoPayment([
    ...lines.map((line) => line.paymentType),
    ...payments.map((payment) => payment.paymentType),
  ]);
  const visitIssue = visitReadinessIssue({
    procedureCount: lines.filter((line) => !isCheckInPlaceholder(line.procedure))
      .length,
    hasDentist: lines.some((line) => line.dentist.trim() !== ""),
  });
  const loaPending = isLoaPending({
    isHmo,
    loaNumber: invoice.loaNumber,
    status,
  });
  // A Cleared visit is locked for dentists; admins and staff can still edit it
  // (and only an admin can reopen it or remove it).
  // Nobody edits a checked visit directly, the superuser included: unlock it first.
  const checkedLock = isVisitLocked(visitCheck);
  const locked = checkedLock || (isLocked(status) && !canDelete && !canEditCleared);
  const dentistNames = [
    ...new Set(lines.map((line) => line.dentist).filter(Boolean)),
  ].join(", ");
  const branchName = branches.find(
    (branch) => branch.id === invoice.branchId,
  )?.name;

  const orSummary = summarizeOr(
    lines.map((line) => ({
      listPrice: line.listPrice ?? line.amountPaid,
      discountAmount: line.discountAmount ?? 0,
      total: line.amountPaid,
      vatBase: line.vatExclusive,
      vat: line.vatAmount,
      statutory:
        isStatutoryDiscount(line.discountReason) &&
        (line.discountAmount ?? 0) > 0,
    })),
  );
  const merchantFee = round2(
    lines.reduce((sum, line) => sum + line.merchantFee, 0),
  );
  const withholdingTax = round2(
    lines.reduce((sum, line) => sum + line.withholdingTax, 0),
  );
  const netCollection = round2(
    lines.reduce((sum, line) => sum + line.netCollection, 0),
  );

  async function handleRemove() {
    const procedures = lines
      .filter((line) => !isCheckInPlaceholder(line.procedure))
      .map((line) => line.procedure);
    const ok = await confirm({
      title: lines.length > 1 ? "Remove this visit?" : "Remove this transaction?",
      message: `${lines.length > 1 ? `All ${lines.length} procedures` : "The procedure"}${payments.length === 0 ? "" : payments.length === 1 ? " and its payment" : ` and its ${payments.length} payments`} ${lines.length > 1 || payments.length > 0 ? "are" : "is"} removed. Deleted items are kept for 30 days; only the superuser can restore them.`,
      details: (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-zinc-500 dark:text-zinc-400">Patient</dt>
          <dd className="font-medium">{first?.patientName ?? "—"}</dd>
          <dt className="text-zinc-500 dark:text-zinc-400">Date</dt>
          <dd>{invoice.visitDate}</dd>
          <dt className="text-zinc-500 dark:text-zinc-400">Procedure</dt>
          <dd className="break-words">{procedures.join(", ") || "—"}</dd>
          <dt className="text-zinc-500 dark:text-zinc-400">Total</dt>
          <dd className="tabular-nums">{currencyFormatter.format(totalDue)}</dd>
          {invoice.invoiceNumber && (
            <>
              <dt className="text-zinc-500 dark:text-zinc-400">Invoice</dt>
              <dd>{invoice.invoiceNumber}</dd>
            </>
          )}
        </dl>
      ),
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) {
      return;
    }
    setIsRemoving(true);
    try {
      await removeInvoiceAction(invoice.id);
      router.push("/cashflow/transactions");
      router.refresh();
    } finally {
      setIsRemoving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <Link
            href="/cashflow/transactions"
            className="text-sm font-medium text-amber-600 hover:text-amber-700 dark:text-amber-400"
          >
            ← Back to transactions
          </Link>
          <h2 className="mt-2 text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
            {invoice.patientId ? (
              <Link
                href={`/cashflow/patients/${invoice.patientId}`}
                className="hover:text-amber-700 hover:underline dark:hover:text-amber-400"
              >
                {first?.patientName}
              </Link>
            ) : (
              first?.patientName
            )}
          </h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {invoice.visitDate} ·{" "}
            {lines.length > 1 ? `${lines.length} procedures` : first?.procedure}
          </p>
          <div className="mt-2">
            {checkedLock ? (
              <StatusPill status={status} />
            ) : (
            <VisitStatusControl
              invoiceId={invoice.id}
              status={status}
              balanceDue={balanceDue}
              isAdmin={canDelete}
              loaMissing={isLoaMissing({
                isHmo,
                loaNumber: invoice.loaNumber,
              })}
              visitIssue={visitIssue}
            />
            )}
            {loaPending && <LoaPendingBadge className="mt-2" />}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 self-start">
          <Link
            href={`/cashflow/transactions/${encodeURIComponent(openedLineId)}/invoice`}
            className="rounded-lg border border-zinc-300 px-3.5 py-2 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Print invoice
          </Link>
          {locked ? (
            <span
              className="rounded-lg border border-dashed border-zinc-300 px-3.5 py-2 text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400"
              title={
                checkedLock
                  ? "Checked and locked. Unlock it first (owners and admins, or anyone given Unlock checked transactions)."
                  : "Cleared visits are locked. An admin or owner (or someone given the privilege) can correct it."
              }
            >
              {checkedLock ? "Checked · locked" : "Cleared · locked"}
            </span>
          ) : (
            <EditTransactionModal
              invoice={invoice}
              lines={lines}
              dentistOptions={dentistOptions}
              branches={branches}
              procedures={procedures}
              discountTypes={discountTypes}
              payments={payments}
              totalDue={totalDue}
            />
          )}
          {canDelete && !checkedLock && (
            <button
              type="button"
              onClick={handleRemove}
              disabled={isRemoving}
              className="rounded-lg border border-red-200 px-3.5 py-2 text-sm font-medium text-red-600 transition-colors hover:bg-red-50 disabled:opacity-60 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950"
            >
              {isRemoving ? "Removing..." : "Remove transaction"}
            </button>
          )}
        </div>
      </div>

      <VisitCheckBanner
        invoiceId={invoice.id}
        status={status}
        procedures={lines.map((line) => line.procedure)}
        check={visitCheck}
        canVerify={canVerify}
        canVerifyHq={canVerifyHq}
        hqReady={hqReady}
        currentUserId={currentUserId}
        isSuperuser={isSuperuser}
        canUnlock={canUnlock}
      />

      <div className="grid grid-cols-1 gap-6 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950 sm:grid-cols-2">
        <DetailField
          label="Invoice number"
          value={invoice.invoiceNumber || "No invoice"}
          mono
        />
        <DetailField label="Date" value={invoice.visitDate} />
        <DetailField label="Patient name" value={first?.patientName ?? "—"} />
        <DetailField label="Dentist" value={dentistNames || "—"} />
        <DetailField label="Visit ID" value={first?.visitId ?? "—"} mono />
        <DetailField label="Transaction type" value={invoice.transactionType} />
        <DetailField label="Visit type" value={invoice.visitType || "—"} />
        <DetailField label="Branch" value={branchName ?? "—"} />
        <DetailField
          label="Reference no."
          value={first?.transactionNumber ?? "—"}
          mono
        />
        {invoice.discountIdNumber && (
          <DetailField
            label={`PWD / Senior ID${invoice.discountIdType ? ` (${invoice.discountIdType})` : ""}`}
            value={
              canSeeIds
                ? invoice.discountIdNumber
                : maskId(invoice.discountIdNumber)
            }
            mono
          />
        )}
        {(isHmo || invoice.loaNumber || invoice.loeNumber) && (
          <>
            <DetailField
              label="LOA number"
              value={
                invoice.loaNumber ||
                (status === "Cleared" ? "—" : "Pending — not received yet")
              }
              mono={Boolean(invoice.loaNumber)}
            />
            <DetailField
              label="LOE number"
              value={invoice.loeNumber || "—"}
              mono={Boolean(invoice.loeNumber)}
            />
          </>
        )}
        {invoice.recallDate && (
          <DetailField
            label="Recall"
            value={`${invoice.recallDate}${invoice.recallReason ? ` — ${invoice.recallReason}` : ""}`}
          />
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="stack-mobile w-full md:min-w-[560px] text-left text-sm">
          <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
            <tr>
              <th className="px-4 py-3 font-medium">Procedure</th>
              <th className="px-4 py-3 text-right font-medium">Price</th>
              <th className="px-4 py-3 font-medium">Discount</th>
              <th className="px-4 py-3 font-medium">VAT</th>
              <th className="px-4 py-3 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {lines.map((line) => (
              <tr key={line.id} className="text-zinc-700 dark:text-zinc-300">
                <td className="px-4 py-3">
                  {line.procedure}
                  {((line.quantity ?? 1) > 1 || line.teeth) && (
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      {(line.quantity ?? 1) > 1
                        ? `${line.quantity} × ${currencyFormatter.format(line.unitPrice ?? 0)}`
                        : ""}
                      {(line.quantity ?? 1) > 1 && line.teeth ? " · " : ""}
                      {line.teeth ? `Teeth: ${line.teeth}` : ""}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                  {currencyFormatter.format(line.listPrice ?? line.amountPaid)}
                </td>
                <td className="px-4 py-3">
                  {(line.discountAmount ?? 0) > 0 ? (
                    <>
                      <span className="tabular-nums">
                        −{currencyFormatter.format(line.discountAmount ?? 0)}
                      </span>
                      <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                        {line.discountReason}
                        {line.discountMode === "percent"
                          ? ` (${line.discountValue}%)`
                          : ""}
                      </span>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3">
                  {line.vatType === "vat" ? "VAT" : "Non-VAT"}
                  {line.vatAmount > 0 && (
                    <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                      {currencyFormatter.format(line.vatAmount)}
                    </span>
                  )}
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-medium tabular-nums text-zinc-900 dark:text-zinc-50">
                  {currencyFormatter.format(line.amountPaid)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 gap-6 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950 sm:grid-cols-3">
        <DetailField
          label="Total due"
          value={currencyFormatter.format(totalDue)}
          currency
        />
        <DetailField
          label="VAT charged"
          value={currencyFormatter.format(orSummary.vat)}
          currency
        />
        <DetailField
          label="Merchant fee (included in payment)"
          value={currencyFormatter.format(merchantFee)}
          currency
        />
        {withholdingTax > 0 && (
          <DetailField
            label="Withholding tax"
            value={currencyFormatter.format(withholdingTax)}
            currency
          />
        )}
        <DetailField
          label="Net collection"
          value={currencyFormatter.format(netCollection)}
          currency
        />
      </div>

      {hasOrDetail(orSummary) && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            OR breakdown
          </h3>
          <div className="max-w-sm">
            <OrBreakdown summary={orSummary} />
          </div>
        </div>
      )}

      <PaymentsManager
        invoiceId={invoice.id}
        totalDue={totalDue}
        payments={payments}
        readOnly
        attachments={attachments}
        locked={checkedLock}
      />

      <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
        <h3 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          Status history
        </h3>
        <StatusHistory entries={statusHistory} />
      </div>

      {auditEntries && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
          <h3 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
            Audit trail
          </h3>
          <AuditTrail
            entries={auditEntries}
            emptyText="No edits have been logged for this visit yet."
          />
        </div>
      )}

      <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
        <h3 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-50">
          Invoice / receipt files
        </h3>
        <AttachmentsPanel
          invoiceId={invoice.id}
          kind="invoice"
          items={attachments.filter(
            (item) => item.kind === "invoice" && item.paymentId === null,
          )}
          buttonLabel="Attach invoice photo / PDF"
          emptyText="No invoice file attached yet."
          locked={checkedLock}
        />
        {attachments.some(
          (item) => item.kind === "receipt" && item.paymentId === null,
        ) && (
          <div className="mt-4 space-y-2">
            <p className="text-xs font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
              Other proof of payment
            </p>
            <AttachmentsPanel
              invoiceId={invoice.id}
              kind="receipt"
              items={attachments.filter(
                (item) => item.kind === "receipt" && item.paymentId === null,
              )}
              buttonLabel="Attach proof of payment"
              locked={checkedLock}
            />
          </div>
        )}
      </div>

      {first?.remarks && (
        <div className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
          <p className="text-xs font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
            Remarks
          </p>
          <p className="mt-1 text-sm text-zinc-900 dark:text-zinc-100">
            {first.remarks}
          </p>
        </div>
      )}
      {confirmDialog}
    </div>
  );
}

function DetailField({
  label,
  value,
  mono,
  currency,
}: {
  label: string;
  value: string;
  mono?: boolean;
  currency?: boolean;
}) {
  return (
    <div>
      <p className="text-xs font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
        {label}
      </p>
      <p
        className={`mt-1 text-sm text-zinc-900 dark:text-zinc-100 ${mono ? "font-mono" : ""} ${
          currency ? "tabular-nums" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}
