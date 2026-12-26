-- Clear all transactional data, keep setup, patients and expenses
-- (Dec 2026, staging first).
--
-- DELETES
--   visits/invoices, procedure lines (transactions), payments, invoice status
--   history, invoice HMO details, branch/HQ checks, HMO billings (+ lines,
--   employers), files attached to visits or payments, trash entries for
--   visits/lines/payments/visit files, and the audit entries of visits,
--   payments and HMO billings.
--
-- KEEPS
--   users, roles/overrides, user branches, branches, procedures, price
--   history, HMO prices, commission tiers and rates, discount types, payment
--   methods, sales targets, patients (+ their HMOs), suppliers, expenses and
--   their files, expense trash entries, audit entries for patients, expenses,
--   users and commission settings, sign-in history, HMO billing number
--   counters (so a new billing never reuses a number already sent to an HMO).
--
-- BEFORE RUNNING
--   1. Take a backup: a Neon branch of the database AND a pg_dump file
--      (scripts/backup-db.sh). See claude/clear-transactional-data-plan.md.
--   2. Run it on the STAGING branch first and check the app there.
--   3. Run step 1 alone and write down the counts.
--
-- NOT TRUNCATE: TRUNCATE ... CASCADE would also empty `attachments`
-- completely, which would remove expense receipts. Plain DELETEs only.
--
-- THIS IS IRREVERSIBLE without the backup.

-- ── 1. Preview: rows that will be deleted / kept (run alone first) ─────
SELECT 'DELETE invoices (visits)'        AS what, count(*) FROM "invoices"
UNION ALL SELECT 'DELETE transactions (procedure lines)', count(*) FROM "transactions"
UNION ALL SELECT 'DELETE payments',                       count(*) FROM "payments"
UNION ALL SELECT 'DELETE invoice_status_history',         count(*) FROM "invoice_status_history"
UNION ALL SELECT 'DELETE invoice_hmo_details',            count(*) FROM "invoice_hmo_details"
UNION ALL SELECT 'DELETE transaction_checks',             count(*) FROM "transaction_checks"
UNION ALL SELECT 'DELETE transaction_hq_checks',          count(*) FROM "transaction_hq_checks"
UNION ALL SELECT 'DELETE hmo_billings',                   count(*) FROM "hmo_billings"
UNION ALL SELECT 'DELETE hmo_billing_lines',              count(*) FROM "hmo_billing_lines"
UNION ALL SELECT 'DELETE hmo_billing_employers',          count(*) FROM "hmo_billing_employers"
UNION ALL SELECT 'DELETE attachments on visits/payments', count(*) FROM "attachments" WHERE "expense_id" IS NULL
UNION ALL SELECT 'DELETE deleted_items (visit trash)',    count(*) FROM "deleted_items"
           WHERE "kind" IN ('visit', 'line', 'payment')
              OR ("kind" = 'attachment' AND coalesce("snapshot"->'attachments'->0->>'expenseId', '') = '')
UNION ALL SELECT 'DELETE audit_log (visits/payments/HMO billing)', count(*) FROM "audit_log"
           WHERE "entity_type" IN ('invoice', 'payment', 'hmo_billing', 'transaction', 'visit')
UNION ALL SELECT 'KEEP patients',                         count(*) FROM "patients"
UNION ALL SELECT 'KEEP patient_hmos',                     count(*) FROM "patient_hmos"
UNION ALL SELECT 'KEEP expenses',                         count(*) FROM "expenses"
UNION ALL SELECT 'KEEP attachments on expenses',          count(*) FROM "attachments" WHERE "expense_id" IS NOT NULL
UNION ALL SELECT 'KEEP suppliers',                        count(*) FROM "suppliers"
UNION ALL SELECT 'KEEP procedures',                       count(*) FROM "procedures"
UNION ALL SELECT 'KEEP users',                            count(*) FROM "users"
UNION ALL SELECT 'KEEP audit_log (other)',                count(*) FROM "audit_log"
           WHERE "entity_type" NOT IN ('invoice', 'payment', 'hmo_billing', 'transaction', 'visit');

-- ── 2. Apply (one transaction: all or nothing) ───────────────────────
BEGIN;

-- HMO billings (lines and employers go with them: ON DELETE CASCADE).
DELETE FROM "hmo_billing_employers";
DELETE FROM "hmo_billing_lines";
DELETE FROM "hmo_billings";

-- Files on visits and payments. Expense files stay.
DELETE FROM "attachments" WHERE "expense_id" IS NULL;

-- Checks, payments, then the lines and the visits.
DELETE FROM "transaction_hq_checks";
DELETE FROM "transaction_checks";
DELETE FROM "payments";
DELETE FROM "transactions";
DELETE FROM "invoice_status_history";
DELETE FROM "invoice_hmo_details";
DELETE FROM "invoices";

-- Trash: visit, line, payment and visit-file snapshots. Expense ones stay.
DELETE FROM "deleted_items"
WHERE "kind" IN ('visit', 'line', 'payment')
   OR ("kind" = 'attachment' AND coalesce("snapshot"->'attachments'->0->>'expenseId', '') = '');

-- Audit trail of visits, payments and HMO billings.
DELETE FROM "audit_log"
WHERE "entity_type" IN ('invoice', 'payment', 'hmo_billing', 'transaction', 'visit');

-- One line in the audit trail saying what was done.
INSERT INTO "audit_log" ("user_name", "action", "entity_type", "summary")
VALUES ('System', 'data.cleared', 'system',
        'Transactional data cleared (visits, payments, HMO billings). Setup, patients and expenses kept.');

COMMIT;

-- ── 3. Check: every number on the DELETE side must be 0 ──────────────
SELECT 'invoices' AS what, count(*) FROM "invoices"
UNION ALL SELECT 'transactions', count(*) FROM "transactions"
UNION ALL SELECT 'payments',     count(*) FROM "payments"
UNION ALL SELECT 'hmo_billings', count(*) FROM "hmo_billings"
UNION ALL SELECT 'visit/payment files', count(*) FROM "attachments" WHERE "expense_id" IS NULL
UNION ALL SELECT 'KEEP patients', count(*) FROM "patients"
UNION ALL SELECT 'KEEP expenses', count(*) FROM "expenses"
UNION ALL SELECT 'KEEP expense files', count(*) FROM "attachments" WHERE "expense_id" IS NOT NULL;

-- ── 4. Optional: reclaim disk space afterwards (run alone, outside a
--       transaction) ────────────────────────────────────────────────────
-- VACUUM (ANALYZE) "transactions", "invoices", "payments", "attachments", "audit_log";
