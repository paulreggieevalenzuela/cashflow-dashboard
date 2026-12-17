/**
 * Turns a form's field errors ({"payment.paymentType": "Choose ..."}) into a
 * readable list for the message above the Save button: which field, and what
 * is wrong with it. Pure (no React), so it can be checked on its own.
 */

export type FieldErrorItem = { field: string; message: string };

/** The visit form's fields, named as they are on screen. */
const FIELD_LABELS: Record<string, string> = {
  date: "Date",
  patientName: "Patient name",
  visitType: "Visit type",
  dentist: "Dentist",
  transferDentist: "Transferred to dentist",
  transactionType: "Transaction type",
  branchId: "Branch",
  hmoEmployer: "Patient's company",
  hmoAccountNumber: "HMO account number",
  lines: "Procedures",
  paymentAmount: "Amount received",
  "payment.amount": "Amount received",
  "payment.paymentType": "Payment type",
  "payment.referenceNo": "Reference no.",
  invoiceNumber: "Invoice number",
  loeNumber: "LOE number",
  discountIdType: "PWD / Senior ID type",
  discountIdNumber: "PWD / Senior ID number",
  recallDate: "Come back on",
  recallReason: "Recall reason",
  remarks: "Remarks",
};

/** Fields of one procedure line. */
const LINE_FIELD_LABELS: Record<string, string> = {
  procedure: "Procedure",
  unitPrice: "Price",
  quantity: "Qty",
  teeth: "Teeth",
  loaNumber: "LOA number",
  discountValue: "Discount value",
  discountMode: "Discount unit",
  discountReason: "Discount type",
  discountTypeId: "Discount type",
  vatType: "VAT",
};

function humanize(key: string): string {
  const spaced = key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[._]/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/** "lines.1.unitPrice" -> "Procedure 2 · Price"; "date" -> "Date". */
export function fieldLabel(key: string): string {
  // The added payments are "Payment 2", "Payment 3"... (the first is the
  // "Amount received" row).
  const extra = /^extraPayments\.(\d+)(?:\.(.+))?$/.exec(key);
  if (extra) {
    const number = Number(extra[1]) + 2;
    const part = extra[2];
    const name =
      part === "amount"
        ? "Amount"
        : part === "paymentType"
          ? "Payment type"
          : part === "referenceNo"
            ? "Reference no."
            : part
              ? humanize(part)
              : "";
    return name ? `Payment ${number} · ${name}` : `Payment ${number}`;
  }
  const line = /^lines\.(\d+)(?:\.(.+))?$/.exec(key);
  if (line) {
    const number = Number(line[1]) + 1;
    const part = line[2];
    if (!part) return `Procedure ${number}`;
    return `Procedure ${number} · ${LINE_FIELD_LABELS[part] ?? humanize(part)}`;
  }
  return FIELD_LABELS[key] ?? humanize(key);
}

/** Every field with a problem, in the order the errors came, once each. */
export function summarizeFieldErrors(
  errors: Readonly<Record<string, string | undefined>>,
): FieldErrorItem[] {
  const seen = new Set<string>();
  const items: FieldErrorItem[] = [];
  for (const [key, message] of Object.entries(errors)) {
    if (!message) continue;
    const field = fieldLabel(key);
    if (seen.has(field)) continue;
    seen.add(field);
    items.push({ field, message });
  }
  return items;
}
