import "dotenv/config";
import { config } from "dotenv";
config({ path: ".env.local", override: true });

// v0.10.0: commission base (merchant fee added back), HMO lines without an
// HMO rate, Ortho/RCM/Loss Bracket on the full amount, recalculation after a
// rate change (checked visits included), the Rate column text, the audit
// trail's paging and search, and the Cleared-editing privilege default.
async function main() {
  const { sql, eq, and } = await import("drizzle-orm");
  const { db } = await import("../src/lib/db/client");
  const { transactions, invoices, commissionTierRates, procedures, auditLog } = await import("../src/lib/db/schema");
  const pricing = await import("../src/lib/cashflow/pricing");
  const calc = await import("../src/lib/cashflow/commission-calc");
  const inv = await import("../src/lib/db/invoices");
  const { listLinesForInvoice } = inv;
  const recalc = await import("../src/lib/db/commission-recalc");
  const tiers = await import("../src/lib/db/commission-tiers");
  const { getCommissionReport } = await import("../src/lib/db/commission-report");
  const reportLib = await import("../src/lib/cashflow/commission-report");
  const audit = await import("../src/lib/db/audit");
  const { roleDefaults } = await import("../src/lib/auth/permissions");

  let fails = 0;
  const check = (name: string, ok: boolean, extra?: unknown) => {
    if (!ok) fails++;
    console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok ? "" : "  -> " + JSON.stringify(extra)}`);
  };
  const near = (a: number | undefined, b: number) => Math.abs((a ?? NaN) - b) < 0.006;

  // ---------------------------------------------------------------- pure
  check("base: price less discount", pricing.commissionAmountBase({ amountPaid: 1000 }) === 1000);
  check("base: withholding tax still taken off", pricing.commissionAmountBase({ amountPaid: 1000, withholdingTax: 20 }) === 980);
  check("base: never negative", pricing.commissionAmountBase({ amountPaid: 10, withholdingTax: 20 }) === 0);
  for (const name of ["Consultation", "Oral Prophylaxis (MILD)", "oral prophylaxis (pedia)", "Temporary Filling", "Permanent Filling (Posterior)", "Permanent Filling - Per Surface (Voco)", "Simple Tooth Extraction"]) {
    check(`Non-VAT (full amount): ${name}`, pricing.commissionBase(1120, { procedureName: name, vatType: "vat" }) === 1120);
  }
  for (const name of ["Ortho Adj", "RCM", "Lost Bracket", "TMJ Consultation", "Complicated Tooth Extraction w/ suture (silk)", "Calcimol", "Flouride Varnish", "Ortho Removal w/ OP", "Bite Raiser per arch", ""]) {
    check(`VAT taken out (₱1,120 -> ₱1,000): ${name || "(blank)"}`, pricing.commissionBase(1120, { procedureName: name, vatType: "non_vat" }) === 1000);
  }
  check("PWD/Senior line (VAT-exempt): amount as charged", pricing.commissionBase(800, { procedureName: "Ortho Adj", vatType: "vat_exempt" }) === 800);
  check("PWD/Senior by discount reason: amount as charged", pricing.commissionBase(800, { procedureName: "Ortho Adj", vatType: "vat", discountReason: "Senior Citizen" }) === 800);
  check("promo discount: VAT still taken out", pricing.commissionBase(1120, { procedureName: "Ortho Adj", vatType: "vat", discountReason: "Promo" }) === 1000);
  const tier10 = { ratePercent: 10, hmoRatePercent: null, hmoPesoValue: null, pesoValue: null };
  const tier20 = { ratePercent: 20, hmoRatePercent: null, hmoPesoValue: null, pesoValue: null };
  check("GHL card: Ortho Adj ₱1,000 at 20% = ₱178.57 ((1,000 − VAT) × 20%, fee not taken off)", pricing.computeCommission(pricing.commissionAmountBase({ amountPaid: 1000 }), "POS (GHL) - CREDIT", tier20, { procedureName: "Ortho Adj", vatType: "non_vat" }) === 178.57);
  check("RCM ₱486 at 20% = ₱86.79", pricing.computeCommission(486, "POS (GHL) - CREDIT", tier20, { procedureName: "RCM", vatType: "non_vat" }) === 86.79);
  check("PF (Non-VAT) ₱250 cash at 10% = ₱25.00 (no VAT to take out)", pricing.computeCommission(250, "Cash", tier10, { procedureName: "Permanent Filling (Posterior)", vatType: "non_vat" }) === 25);
  check("VAT procedure ₱24,300 at 20% = ₱4,339.29 (VAT taken out)", pricing.computeCommission(24300, "POS (GHL) - DEBIT", tier20, { procedureName: "Ortho Package (Complex Case)", vatType: "vat" }) === 4339.29);
  check("HMO with no HMO rate uses the regular %: PF ₱700 Maxicare = ₱70", pricing.computeCommission(700, "Maxicare", tier10, { procedureName: "Permanent Filling (Posterior)", vatType: "non_vat" }) === 70);
  check("HMO rate wins when set", pricing.computeCommission(700, "Maxicare", { ...tier10, hmoRatePercent: 5 }, { procedureName: "Permanent Filling (Posterior)", vatType: "non_vat" }) === 35);
  check("HMO 0% set on purpose stays 0", pricing.computeCommission(700, "Maxicare", { ...tier10, hmoRatePercent: 0 }, { procedureName: "Permanent Filling (Posterior)", vatType: "non_vat" }) === 0);
  check("HMO peso value is a flat amount", pricing.computeCommission(250, "Medicard", { ratePercent: 0, hmoRatePercent: null, hmoPesoValue: 250 }, { procedureName: "Temporary Filling" }) === 250);
  check("no rate at all = 0", pricing.computeCommission(700, "Maxicare", undefined, { procedureName: "PF" }) === 0);
  check("X-ray flat peso on HMO", pricing.computeCommission(500, "Maxicare", { ratePercent: 0, hmoRatePercent: null, hmoPesoValue: null, pesoValue: 70 }, { procedureName: "Panoramic Xray" }) === 70);

  const d = (amount: number, pay: string, rate: Parameters<typeof pricing.computeCommissionDetail>[2], name: string) =>
    pricing.describeCommissionDetail(pricing.computeCommissionDetail(amount, pay, rate, { procedureName: name }), pay);
  check("Rate text: peso HMO shows pesos, not 112%", d(250, "Medicard", { ratePercent: 0, hmoRatePercent: null, hmoPesoValue: 250 }, "Temporary Filling") === "₱250 (HMO)", d(250, "Medicard", { ratePercent: 0, hmoRatePercent: null, hmoPesoValue: 250 }, "Temporary Filling"));
  check("Rate text: HMO falling back to the regular %", d(700, "Maxicare", tier10, "PF") === "10% (HMO)");
  check("Rate text: cash %", d(700, "Cash", tier20, "Ortho Adj") === "20%");
  check("Rate text: no rate = blank", d(700, "Cash", undefined, "PF") === "");
  check("report Rate column: blank label = 'No rate set'", reportLib.rateText({ date: "", visitId: "", patientName: "", dentist: "", branchName: "", procedure: "", paymentType: "", netCollection: 1, commission: 0, rateLabel: "" }) === reportLib.NO_RATE_TEXT);

  const maps = {
    individual: new Map([["D1:P2", { ratePercent: 30, hmoRatePercent: null, hmoPesoValue: null }]]),
    tier: new Map([["1:P1", tier10], ["1:P2", tier20]]),
    dentistTier: new Map([["D1", 1], ["D2", 1]]),
  };
  const line = { dentistUserId: "D1", procedureId: "P1", procedure: "PF", paymentType: "Cash", amountPaid: 1120, vatType: "vat" };
  check("line: tier rate", calc.commissionForLine(line, maps).main === 100);
  check("line: own rate wins over the tier", calc.commissionForLine({ ...line, procedureId: "P2" }, maps).main === 300);
  const tr = calc.commissionForLine({ ...line, transferDentistUserId: "D2" }, maps);
  check("line: transferred = 50/50 at the main dentist's rate", tr.main === 50 && tr.transfer === 50 && tr.total === 100, tr);
  check("line: no dentist = nothing", calc.commissionForLine({ ...line, dentistUserId: null }, maps).total === 0);
  check("line: second procedure is rated exactly like the first", calc.commissionForLine({ ...line, procedure: "PF 2" }, maps).main === 100);

  // VAT type picked on the price list decides (Nov 2026), the name rule only for unlinked lines.
  const vatMaps = { ...maps, procedureVat: new Map([["P1", "non_vat" as const], ["P2", "vat" as const]]) };
  check("chosen Non-VAT on the price list: full amount", calc.commissionForLine({ ...line, procedure: "Ortho Adj" }, vatMaps).main === 112);
  check("chosen VAT on the price list beats the name rule", calc.commissionForLine({ ...line, procedureId: "P2", procedure: "Consultation" }, vatMaps).main === 300);
  check("unlinked line: name rule (Consultation = Non-VAT)", calc.commissionForLine({ ...line, procedureId: "P9", procedure: "Consultation" }, { ...vatMaps, tier: new Map([["1:P9", tier10]]) }).main === 112);
  check("PWD line on a VAT procedure: still the full amount", calc.commissionForLine({ ...line, procedureId: "P2", vatType: "vat_exempt" }, vatMaps).main === 336);
  check("stored VAT type normalises", pricing.toProcedureVatType("vat") === "vat" && pricing.toProcedureVatType("non_vat") === "non_vat" && pricing.toProcedureVatType("vat_exempt") === "non_vat" && pricing.toProcedureVatType(null) === "non_vat");
  // A line never earns more than its amount (clinic, Dec 2026).
  check("₱250 HMO value on a ₱100 Avega Temporary Filling: regular 10% = ₱10 (Laborte)", pricing.computeCommission(100, "Avega", { ...tier10, hmoPesoValue: 250 }, { procedureName: "Temporary Filling" }) === 10);
  check("cap: same rate on a ₱250+ HMO line still earns ₱250", pricing.computeCommission(300, "Maxicare", { ...tier10, hmoPesoValue: 250 }, { procedureName: "Temporary Filling" }) === 250);
  check("Avega ₱100 TF: Rate column says 10% (HMO)", d(100, "Avega", { ...tier10, hmoPesoValue: 250 }, "Temporary Filling") === "10% (HMO)", d(100, "Avega", { ...tier10, hmoPesoValue: 250 }, "Temporary Filling"));
  check("cap: Rate column says when a cash peso rate was capped", d(20, "Cash", { ...tier10, pesoValue: 30 }, "Periapical Xray") === "₱30, up to the line amount", d(20, "Cash", { ...tier10, pesoValue: 30 }, "Periapical Xray"));
  check("cap: a flat cash peso rate is capped too", pricing.computeCommission(20, "Cash", { ...tier10, pesoValue: 30 }, { procedureName: "Periapical Xray" }) === 20);
  check("cap: percent rates are never affected", pricing.computeCommission(1120, "Cash", tier20, { procedureName: "Ortho Adj" }) === 200);
  check("cap: a ₱0 line earns ₱0", pricing.computeCommission(0, "Avega", { ...tier10, hmoPesoValue: 250 }, { procedureName: "Temporary Filling" }) === 0);
  check("HMO value exactly equal to the line still applies (₱250 on ₱250)", pricing.computeCommission(250, "Medicard", { ...tier10, hmoPesoValue: 250 }, { procedureName: "Temporary Filling" }) === 250);
  check("own HMO-only value, no tier, ₱100 HMO line: nothing to fall back on = ₱0", calc.commissionForLine({ dentistUserId: "D9", procedureId: "PX", procedure: "Temporary Filling", paymentType: "Avega", amountPaid: 100, vatType: "non_vat" }, { ...maps, individual: new Map([["D9:PX", { ratePercent: 0, hmoRatePercent: null, hmoPesoValue: 250 }]]) }).main === 0);
  // An own rate that only sets the HMO value keeps the tier's rate for cash (Dec 2026).
  const hmoOnly = { ...maps, individual: new Map([["D1:P1", { ratePercent: 0, hmoRatePercent: null, hmoPesoValue: 250 }]]) };
  const tfCash = { dentistUserId: "D1", procedureId: "P1", procedure: "Temporary Filling", paymentType: "Cash", amountPaid: 540, vatType: "non_vat" };
  check("own HMO-only rate: cash Temporary Filling earns the tier's 10% (₱54), not ₱0", calc.commissionForLine(tfCash, hmoOnly).main === 54, calc.commissionForLine(tfCash, hmoOnly));
  check("own HMO-only rate: HMO line still earns its ₱250", calc.commissionForLine({ ...tfCash, paymentType: "Maxicare", amountPaid: 300 }, hmoOnly).main === 250);
  check("own HMO-only rate: Avega ₱100 line earns the tier's 10% = ₱10 (Laborte)", calc.commissionForLine({ ...tfCash, paymentType: "Avega", amountPaid: 100 }, hmoOnly).main === 10, calc.commissionForLine({ ...tfCash, paymentType: "Avega", amountPaid: 100 }, hmoOnly));
  check("own cash rate set: it wins over the tier", calc.commissionForLine({ ...tfCash, procedureId: "P2" }, maps).main === 162);
  check("own rate, no tier: unchanged (0% = nothing)", calc.commissionForLine({ ...tfCash, dentistUserId: "D9" }, { ...hmoOnly, individual: new Map([["D9:P1", { ratePercent: 0, hmoRatePercent: null, hmoPesoValue: 250 }]]) }).main === 0);
  // Commission report search.
  const sample = [
    { date: "2026-12-01", visitId: "20261201-013", patientName: "Laborte, Grazielle", dentist: "Anna Beatrice Perez", branchName: "Marikina", procedure: "Temporary Filling", paymentType: "Avega", netCollection: 100, commission: 10, rateLabel: "10% (HMO)" },
    { date: "2026-12-03", visitId: "20261203-063", patientName: "Sacris, Rony", dentist: "Anna Beatrice Perez", branchName: "Cainta", procedure: "Temporary Filling", paymentType: "Cash", netCollection: 540, commission: 54, rateLabel: "10%" },
  ];
  check("report search: one word", reportLib.filterCommissionRows(sample, "laborte").length === 1);
  check("report search: every word must match", reportLib.filterCommissionRows(sample, "temporary avega").length === 1 && reportLib.filterCommissionRows(sample, "temporary filling").length === 2);
  check("report search: visit ID and branch", reportLib.filterCommissionRows(sample, "20261203").length === 1 && reportLib.filterCommissionRows(sample, "cainta").length === 1);
  check("report search: blank = everything", reportLib.filterCommissionRows(sample, "  ").length === 2);
  // HMO Consultation: no commission (clinic, Nov 2026).
  check("HMO Consultation: ₱0 even with an HMO peso rate", pricing.computeCommission(500, "Maxicare", { ...tier10, hmoPesoValue: 100 }, { procedureName: "Consultation" }) === 0);
  check("HMO Consultation: Rate column says why", d(500, "Maxicare", tier10, "Consultation") === "None (HMO consultation)");
  check("Cash Consultation still earns", pricing.computeCommission(500, "Cash", tier10, { procedureName: "Consultation" }) === 50);
  check("HMO TMJ Consultation is not the plain Consultation", pricing.computeCommission(1120, "Maxicare", tier10, { procedureName: "TMJ Consultation" }) === 100);
  const { closestProcedure } = await import("../src/lib/db/unlinked-procedures");
  const plist = [{ id: "a", name: "Lost Bracket" }, { id: "b", name: "Ortho Adj" }, { id: "c", name: "Ortho Installation" }];
  check("suggestion: Loss Bracket -> Lost Bracket", closestProcedure("Loss Bracket", plist)?.id === "a");
  check("suggestion: 'ortho-adj ' -> Ortho Adj", closestProcedure("ortho-adj ", plist)?.id === "b");
  check("suggestion: no guess for Ortho Balance when only Ortho Adj is listed", closestProcedure("Ortho Balance", plist) === undefined);
  // Names as typed on live visits (Nov 2026) against the clinic's price list.
  const live = ["Lost Bracket", "Ortho Adj", "Ortho Balance (Old package)", "Ortho Package (Simple Case)", "Plastic Denture - Complete", "Plastic Denture - Partial (Per Arch) 1-3 pontics", "Plastic Denture - Partial 4 pontics up to full", "Porcelain Denture - Partial 1-3 pontics", "Denture Repair", "Retainers (Hawley)-per arch", "Retainers (Invisible)-per arch", "Retainer Repair", "Consultation", "TMJ Consultation"].map((name, i) => ({ id: String(i), name }));
  const guess = (n: string) => closestProcedure(n, live)?.name;
  check("suggestion: Ortho Balance -> Ortho Balance (Old package)", guess("Ortho Balance") === "Ortho Balance (Old package)", guess("Ortho Balance"));
  check("suggestion: long Plastic Denture name -> Partial 4 pontics up to full", guess("Plastic Denture (Partial)- 4 pontics and up to Full (#UPPER, LOWER)") === "Plastic Denture - Partial 4 pontics up to full", guess("Plastic Denture (Partial)- 4 pontics and up to Full (#UPPER, LOWER)"));
  check("suggestion: no guess for Denture Trial w/balance", guess("Denture Trial w/balance") === undefined, guess("Denture Trial w/balance"));
  check("suggestion: no guess for Retainers Install W/Balance", guess("Retainers Install W/Balance") === undefined, guess("Retainers Install W/Balance"));
  check("suggestion: 'Plastic Denture' alone is ambiguous", guess("Plastic Denture") === undefined, guess("Plastic Denture"));
  check("suggestion: consultation -> Consultation (not TMJ)", guess("consultation") === "Consultation");
  const { noRateReason } = await import("../src/lib/db/commission-report");
  check("no-rate reason: not on the price list", noRateReason(maps, "D1", null) === "Not on the price list");
  check("no-rate reason: dentist without account", noRateReason(maps, null, "P1") === "Dentist has no account");
  check("no-rate reason: dentist without tier", noRateReason(maps, "D9", "P1") === "Dentist has no tier");
  check("no-rate reason: tier has no rate", noRateReason(maps, "D1", "P7") === "No rate set");
  check("price list VAT rule: basic procedures Non-VAT", ["Consultation", "Oral Prophylaxis (SEVERE)", "Temporary Filling", "Permanent Filling (Anterior)", "Simple Tooth Extraction"].every((n) => pricing.procedureVatType(n) === "non_vat"));
  check("price list VAT rule: everything else VAT", ["Ortho Adj", "RCM", "Lost Bracket", "Calcimol", "Reservation Fee", "TMJ Consultation", "Periapical Xray", "Complicated Tooth Extraction w/ suture (silk)"].every((n) => pricing.procedureVatType(n) === "vat"));
  check("Edit Cleared transactions: admin and owner by default", roleDefaults("admin").includes("visit.edit_cleared") && roleDefaults("owner").includes("visit.edit_cleared"));
  check("Edit Cleared transactions: not staff or dentist by default", !roleDefaults("staff").includes("visit.edit_cleared") && !roleDefaults("dentist").includes("visit.edit_cleared"));

  // ------------------------------------------------------------ database
  const ctx = { userId: "1b14c8a2-1788-4dbc-97d6-d7629b68cf61", userName: "Test Runner", isAdmin: true, canEditCleared: true };
  const DENTIST = "Anna Beatrice Perez"; // tier 1, own rate: Temporary Filling 0% + ₱250 HMO
  const PATIENT = "ZZ Commission Rules";
  const ANT = "25c705b9-48f6-4631-a4a2-5d4e8afb3dcc";
  const lineOf = (procedure: string, unitPrice: number) => ({
    id: "", procedure, unitPrice, quantity: 1, teeth: "", discountTypeId: "", discountReason: "",
    discountMode: "" as const, discountValue: 0, vatType: "non_vat" as const, loaNumber: "",
  });
  const base = {
    date: "2026-11-05", invoiceNumber: "", patientName: PATIENT, transactionType: "Visit", visitType: "" as const,
    branchId: ANT, remarks: "", discountIdType: "", discountIdNumber: "", recallDate: "", recallReason: "", loeNumber: "",
    dentist: DENTIST, transferDentist: "",
  };
  const cleanup = async () => {
    const ids = await db.select({ id: invoices.id }).from(invoices).innerJoin(transactions, eq(transactions.invoiceId, invoices.id)).where(eq(transactions.patientName, PATIENT));
    for (const r of new Set(ids.map((x) => x.id))) await inv.deleteInvoice(r, ctx as never).catch(() => undefined);
    await db.execute(sql`delete from transactions where patient_name = ${PATIENT}`);
  };
  const [orthoAdj] = await db.select().from(procedures).where(eq(procedures.name, "Ortho Adj"));
  const [tier1Ortho] = await db.select().from(commissionTierRates).where(and(eq(commissionTierRates.tier, 1), eq(commissionTierRates.procedureId, orthoAdj.id)));
  const originalOrtho = tier1Ortho.ratePercent;
  // The price list's VAT type now decides: start from the clinic's rule
  // (as scripts/sql/2026-11-procedure-vat-types.sql does) and put the
  // stored values back afterwards.
  const storedVat = await db.select({ id: procedures.id, name: procedures.name, v: procedures.defaultVatType }).from(procedures);
  for (const p of storedVat) {
    const rule = pricing.procedureVatType(p.name);
    if (p.v !== rule) await db.update(procedures).set({ defaultVatType: rule }).where(eq(procedures.id, p.id));
  }
  const rcmProc = storedVat.find((p) => p.name === "RCM")!;
  await cleanup();
  try {
    // Two procedures on one HMO visit (the "second procedure has no commission" case).
    const hmo = await inv.createInvoice({
      ...base,
      lines: [lineOf("Oral Prophylaxis (MILD)", 250), lineOf("Permanent Filling (Posterior)", 700), lineOf("Consultation", 150)],
      payment: { amount: 0, paymentType: "Maxicare", referenceNo: "" },
    }, ctx);
    check("HMO visit with 3 procedures saved", hmo.ok, hmo);
    const hmoLines = await listLinesForInvoice((hmo as { invoiceId: string }).invoiceId);
    const by = (name: string) => hmoLines.find((l) => l.procedure === name);
    check("1st procedure (OP, Non-VAT, HMO 10%) = ₱25", near(by("Oral Prophylaxis (MILD)")?.commissionAmount, 25), by("Oral Prophylaxis (MILD)"));
    check("2nd procedure (PF, Non-VAT, no HMO rate -> tier 10%) = ₱70", near(by("Permanent Filling (Posterior)")?.commissionAmount, 70), by("Permanent Filling (Posterior)"));
    check("3rd procedure (Consultation on HMO) = ₱0 (no commission on HMO consultations)", near(by("Consultation")?.commissionAmount, 0), by("Consultation"));

    // Two procedures on a cash visit.
    const cash = await inv.createInvoice({
      ...base,
      lines: [lineOf("Permanent Filling (Posterior)", 1120), lineOf("Simple Tooth Extraction", 560)],
      payment: { amount: 1680, paymentType: "Cash", referenceNo: "" },
    }, ctx);
    const cashLines = await listLinesForInvoice((cash as { invoiceId: string }).invoiceId);
    check("cash visit: both Non-VAT procedures earn on the full amount (₱112 + ₱56)", cashLines.length === 2 && near(cashLines[0].commissionAmount, 112) && near(cashLines[1].commissionAmount, 56), cashLines.map((l) => [l.procedure, l.vatType, l.commissionAmount]));

    // Adding a procedure later (Edit transaction) is rated the same way.
    const cashId = (cash as { invoiceId: string }).invoiceId;
    const edited = await inv.updateInvoice(cashId, {
      ...base,
      lines: [
        { ...lineOf("Permanent Filling (Posterior)", 1120), id: cashLines[0].id },
        { ...lineOf("Simple Tooth Extraction", 560), id: cashLines[1].id },
        lineOf("Oral Prophylaxis (MILD)", 336),
      ],
      payment: undefined,
    }, ctx);
    const afterEdit = await listLinesForInvoice(cashId);
    check("edit: a 3rd procedure added later earns too (OP ₱336 = ₱33.60)", edited.ok && afterEdit.length === 3 && near(afterEdit.find((l) => l.procedure === "Oral Prophylaxis (MILD)")?.commissionAmount, 33.6), afterEdit.map((l) => [l.procedure, l.commissionAmount]));
    check("edit: the first two keep their commission", near(afterEdit.find((l) => l.procedure.startsWith("Permanent"))?.commissionAmount, 112) && near(afterEdit.find((l) => l.procedure.startsWith("Simple"))?.commissionAmount, 56));

    // A VAT procedure: VAT taken out before the rate.
    const vatVisit = await inv.createInvoice({
      ...base,
      lines: [lineOf("Bite Raiser per arch", 1120)],
      payment: { amount: 1120, paymentType: "Cash", referenceNo: "" },
    }, ctx);
    const [vatLine] = await listLinesForInvoice((vatVisit as { invoiceId: string }).invoiceId);
    check("VAT procedure: (₱1,120 − VAT) × 20% = ₱200", vatLine?.vatType === "vat" && near(vatLine.commissionAmount, 200), vatLine && [vatLine.vatType, vatLine.commissionAmount]);

    // GHL card: commission on the amount before the merchant fee.
    const card = await inv.createInvoice({
      ...base,
      lines: [lineOf("Ortho Adj", 1000), lineOf("RCM", 500)],
      payment: { amount: 1500, paymentType: "POS (GHL) - CREDIT", referenceNo: "" },
    }, ctx);
    check("card visit saved", card.ok, card);
    const cardId = (card as { invoiceId: string }).invoiceId;
    let cardLines = await listLinesForInvoice(cardId);
    const ortho = () => cardLines.find((l) => l.procedure === "Ortho Adj");
    const rcm = () => cardLines.find((l) => l.procedure === "RCM");
    console.log("ortho line", JSON.stringify({ net: ortho()?.netCollection, fee: ortho()?.merchantFee, c: ortho()?.commissionAmount }));
    check("GHL: net collection still has the fee taken off", (ortho()?.merchantFee ?? 0) > 0 && near(ortho()?.netCollection, 1000 - (ortho()?.merchantFee ?? 0)), ortho());
    check("GHL: Ortho Adj (VAT) on ₱1,000 less VAT at 20% = ₱178.57 (fee not taken off)", near(ortho()?.commissionAmount, 178.57), ortho());
    check("GHL: RCM (VAT) ₱500 less VAT at 20% = ₱89.29", near(rcm()?.commissionAmount, 89.29), rcm());
    check("new lines follow the price list: Ortho Adj and RCM saved as VAT", ortho()?.vatType === "vat" && rcm()?.vatType === "vat" && (ortho()?.vatAmount ?? 0) > 0, [ortho()?.vatType, rcm()?.vatType, ortho()?.vatAmount]);
    check("new lines follow the VAT rule: basic procedures saved as Non-VAT", hmoLines.every((l) => l.vatType === "non_vat"), hmoLines.map((l) => l.vatType));

    // Perez's own Temporary Filling override (₱250 HMO): flat ₱250, shown as pesos.
    const tf = await inv.createInvoice({
      ...base,
      lines: [lineOf("Temporary Filling", 250)],
      payment: { amount: 0, paymentType: "Medicard", referenceNo: "" },
    }, ctx);
    const [tfLine] = await listLinesForInvoice((tf as { invoiceId: string }).invoiceId);
    check("own HMO peso override: ₱250 flat", near(tfLine.commissionAmount, 250), tfLine);
    const rep = await getCommissionReport({ from: "2026-11-05", to: "2026-11-05", branchId: null, dentistUserId: null, branchName: "", dentistLabel: "", sort: "date", dir: "asc" });
    const mine = rep.rows.filter((r) => r.patientName === PATIENT);
    const tfRow = mine.find((r) => r.procedure === "Temporary Filling");
    check("report Rate column: '₱250 (HMO)', not '112% (HMO)'", reportLib.rateText(tfRow!) === "₱250 (HMO)", tfRow);
    check("report Rate column: PF on HMO shows '10% (HMO)'", reportLib.rateText(mine.find((r) => r.procedure === "Permanent Filling (Posterior)")!) === "10% (HMO)");
    check("report Rate column: Ortho Adj '20%'", reportLib.rateText(mine.find((r) => r.procedure === "Ortho Adj")!) === "20%");

    // Check (lock) the card visit, then change the tier rate: it is recalculated anyway.
    await db.execute(sql`insert into transaction_checks (transaction_id, checked_by_name) select id, 'Test' from transactions where invoice_id = ${cardId} on conflict do nothing`);
    await tiers.setTierRate(1, orthoAdj.id, { ratePercent: 15, hmoRatePercent: null, pesoValue: null, hmoPesoValue: null });
    const r1 = await recalc.recalculateCommissions({ procedureIds: [orthoAdj.id] });
    cardLines = await listLinesForInvoice(cardId);
    check("rate change: checked visit recalculated too (₱178.57 -> ₱133.93)", near(ortho()?.commissionAmount, 133.93), ortho());
    check("rate change: other procedures untouched (RCM still ₱89.29)", near(rcm()?.commissionAmount, 89.29), rcm());
    // RCM switched to Non-VAT on the price list: its saved lines (checked
    // ones too) earn on the full amount, new RCM lines are saved Non-VAT,
    // and the receipt already issued keeps its VAT.
    const admin = await import("../src/lib/db/procedure-admin");
    const rcmRow = (await admin.listProcedureAdminRows()).find((r) => r.id === rcmProc.id)!;
    const sw = await admin.updateProcedure(rcmProc.id, { name: rcmRow.name, vatType: "non_vat", price: rcmRow.price, priceBasis: rcmRow.priceBasis, active: rcmRow.active, note: "", payerPrices: rcmRow.payerPrices }, { userId: null, name: "Test" }, true);
    check("VAT switch reported", sw.ok && sw.vatChange?.from === "vat" && sw.vatChange?.to === "non_vat", sw);
    const r5 = await recalc.recalculateCommissions({ procedureIds: [rcmProc.id] });
    cardLines = await listLinesForInvoice(cardId);
    check("VAT switch: saved RCM line now on the full amount (₱500 × 20% = ₱100)", near(rcm()?.commissionAmount, 100) && r5.changed >= 1, rcm());
    check("VAT switch: the issued receipt keeps its VAT", rcm()?.vatType === "vat" && (rcm()?.vatAmount ?? 0) > 0, rcm());
    const rcmNew = await inv.createInvoice({ ...base, lines: [lineOf("RCM", 500)], payment: { amount: 500, paymentType: "Cash", referenceNo: "" } }, ctx);
    const [rcmNewLine] = await listLinesForInvoice((rcmNew as { invoiceId: string }).invoiceId);
    check("VAT switch: a new RCM line is saved Non-VAT", rcmNewLine?.vatType === "non_vat" && near(rcmNewLine?.vatAmount, 0), rcmNewLine);
    const sw2 = await admin.updateProcedure(rcmProc.id, { name: rcmRow.name, vatType: "vat", price: rcmRow.price, priceBasis: rcmRow.priceBasis, active: rcmRow.active, note: "", payerPrices: rcmRow.payerPrices }, { userId: null, name: "Test" }, true);
    await recalc.recalculateCommissions({ procedureIds: [rcmProc.id] });
    cardLines = await listLinesForInvoice(cardId);
    check("VAT switch back: ₱89.29 again", sw2.ok && near(rcm()?.commissionAmount, 89.29), rcm());
    const same = await admin.updateProcedure(rcmProc.id, { name: rcmRow.name, price: rcmRow.price, priceBasis: rcmRow.priceBasis, active: rcmRow.active, note: "", payerPrices: rcmRow.payerPrices }, { userId: null, name: "Test" }, true);
    check("edit without a VAT type keeps it (no change reported)", same.ok && !same.vatChange, same);

    check("rate change: result counts the change", r1.changed >= 1 && r1.difference <= -44, r1);
    await db.execute(sql`update transactions set commission_amount = 1 where invoice_id = ${cardId} and procedure = 'Ortho Adj'`);
    const dry = await recalc.recalculateCommissions({ procedureIds: [orthoAdj.id] }, { dryRun: true });
    const [afterDry] = await db.select().from(transactions).where(and(eq(transactions.invoiceId, cardId), eq(transactions.procedure, "Ortho Adj")));
    check("dry run reports the change but saves nothing", dry.changed >= 1 && dry.samples.length >= 1 && Number(afterDry.commissionAmount) === 1, { dry: dry.changed, c: afterDry.commissionAmount });
    await recalc.recalculateCommissions({ procedureIds: [orthoAdj.id] });
    const r2 = await recalc.recalculateCommissions({ procedureIds: [orthoAdj.id] });
    check("recalculating again changes nothing", r2.changed === 0, r2);
    check("empty scope does nothing", (await recalc.recalculateCommissions({ procedureIds: [] })).lines === 0);

    // A line saved before its procedure was on the price list gets linked.
    const tfId = tfLine.id;
    await db.execute(sql`update transactions set procedure_id = null, commission_amount = 0 where id = ${tfId}`);
    const r3 = await recalc.recalculateCommissions({ dentistUserIds: [tfLine.dentistUserId!] });
    const [relinked] = await db.select().from(transactions).where(eq(transactions.id, tfId));
    check("recalc links an unlinked line by name and prices it", !!relinked.procedureId && Number(relinked.commissionAmount) === 250 && r3.linked >= 1, { pid: relinked.procedureId, c: relinked.commissionAmount, r3 });

    // A line saved before the dentist had an account gets linked by name.
    await db.execute(sql`update transactions set dentist_user_id = null, commission_amount = 0 where id = ${tfId}`);
    const r4 = await recalc.recalculateCommissions({});
    const [relinked2] = await db.select().from(transactions).where(eq(transactions.id, tfId));
    check("recalc links an unlinked dentist by name and prices the line", relinked2.dentistUserId === tfLine.dentistUserId && Number(relinked2.commissionAmount) === 250 && r4.linked >= 1, { d: relinked2.dentistUserId, c: relinked2.commissionAmount, r4 });

    // A line typed "Loss Bracket" (not on the price list) earns ₱0 until it
    // is linked to Lost Bracket; then it earns Lost Bracket's tier rate and
    // keeps its name.
    const unlinkedLib = await import("../src/lib/db/unlinked-procedures");
    const [lostBracket] = await db.select().from(procedures).where(eq(procedures.name, "Lost Bracket"));
    await db.execute(sql`update transactions set procedure = 'Loss Bracket', procedure_id = null, commission_amount = 0, payment_type = 'GCash', amount_paid = 500 where id = ${tfId}`);
    const listed = (await unlinkedLib.listUnlinkedProcedures()).find((u) => u.name === "Loss Bracket");
    check("unlinked list shows 'Loss Bracket' with its suggestion", !!listed && listed.lines >= 1 && listed.suggestionName === "Lost Bracket", listed);
    const linkedCount = await unlinkedLib.linkUnlinkedProcedure("  loss bracket ", lostBracket.id);
    const r6 = await recalc.recalculateCommissions({ procedureIds: [lostBracket.id] });
    const [lb] = await db.select().from(transactions).where(eq(transactions.id, tfId));
    check("linking: line linked, name kept, commission worked out (₱500 VAT at 20% = ₱89.29)", linkedCount >= 1 && lb.procedureId === lostBracket.id && lb.procedure === "Loss Bracket" && Number(lb.commissionAmount) === 89.29 && r6.changed >= 1, { linkedCount, p: lb.procedure, c: lb.commissionAmount });
    check("linking: name gone from the unlinked list", !(await unlinkedLib.listUnlinkedProcedures()).some((u) => u.name === "Loss Bracket"));

    // Audit page: paging and search.
    const marker = `zzaudit${Date.now()}`;
    for (let i = 0; i < 7; i++) {
      await audit.logAudit({ action: "commission.tier_rate_set", entityType: "commission", summary: `Test ${marker} entry ${["alpha", "bravo", "charlie", "delta", "echo", "foxtrot", "golf"][i]}`, changes: [{ field: `Ortho Adj · Tier 1 ${marker}`, from: "20%", to: "15%" }], actor: { userId: null, name: "Test Runner" } });
    }
    const p1 = await audit.listAuditPage({ q: marker, page: 1, pageSize: 5 });
    const p2 = await audit.listAuditPage({ q: marker, page: 2, pageSize: 5 });
    check("audit search: total counts every match", p1.total === 7, p1.total);
    check("audit paging: 5 then 2, no overlap", p1.entries.length === 5 && p2.entries.length === 2 && !p2.entries.some((e) => p1.entries.some((f) => f.id === e.id)));
    check("audit paging: newest first", p1.entries[0].summary.endsWith("entry golf"), p1.entries[0].summary);
    const g = await audit.listAuditPage({ group: "commission", q: marker, page: 1, pageSize: 50 });
    check("audit group 'commission' filter", g.total === 7);
    const gv = await audit.listAuditPage({ group: "visit", q: marker, page: 1, pageSize: 50 });
    check("audit group 'visit' excludes them", gv.total === 0);
    const words = await audit.listAuditPage({ q: `${marker} delta`, page: 1, pageSize: 50 });
    check("audit search: several words narrow it down", words.total === 1, words.total);
    const inDetails = await audit.listAuditPage({ q: `Tier 1 ${marker}`, page: 1, pageSize: 50 });
    check("audit search looks inside the changed fields", inDetails.total === 7, inDetails.total);
    const odd = await audit.listAuditPage({ q: "100%_x", page: 1, pageSize: 5 });
    check("audit search: % and _ typed are not wildcards", odd.total === 0, odd.total);
    await db.delete(auditLog).where(sql`${auditLog.summary} like ${`%${marker}%`}`);
  } finally {
    await db.update(commissionTierRates).set({ ratePercent: originalOrtho }).where(eq(commissionTierRates.id, tier1Ortho.id));
    for (const p of storedVat) await db.update(procedures).set({ defaultVatType: p.v }).where(eq(procedures.id, p.id));
    await cleanup();
  }

  console.log(fails === 0 ? "\nALL PASS" : `\n${fails} FAILED`);
  process.exit(fails === 0 ? 0 : 1);
}
main().catch((e) => { console.error(e); process.exit(1); });
