# Changelog

All notable changes to the ADT Dental Clinic Cashflow app. The version is in
`package.json` and `src/lib/cashflow/version.ts` (shown at the foot of the Help
page). Newest first.

## 0.12.1 — 2026-12-17

Commission fixes from the clinic's December check, phones fit the screen, and a new expense category.

### Fixed

- **A fixed HMO peso value only applies to HMO lines worth at least that
  much.** A cheaper HMO line earns the regular rate instead: a Temporary
  Filling billed ₱100 to Avega with Dr. Perez's ₱250 HMO value now earns
  10% = ₱10 (Laborte, Dec 1), like any other Temporary Filling. HMO lines of
  ₱250 or more still earn ₱250.
- **A line never earns more commission than its amount.** Any other fixed
  peso rate bigger than the line is cut down to the line's amount; the Rate
  column then says "up to the line amount".
- **An own rate overrides only what it sets.** A dentist's own rate that
  only sets an HMO value (e.g. Dr. Perez's Temporary Filling: ₱250 on HMO,
  0% otherwise) now keeps the tier's regular rate for cash and other
  payments. A cash Temporary Filling no longer shows "No rate set" (Sacris,
  Dec 3: ₱540 at 10% = ₱54). An own rate with a cash % or peso value still
  wins over the tier.

### Added

- **Overview per branch.** A **Branch** picker next to Month: All
  branches, or one clinic (every card then shows that clinic only). On All
  branches a **By branch** card lists each clinic side by side for the
  period (transactions, amount paid, collected, net collection, expenses)
  with an All branches total; a clinic's name opens its own Overview. People
  with several clinics pick among theirs; one clinic = that clinic only.
- **Add another payment** when adding a transaction ("Payment received
  now"): a visit paid two or more ways (e.g. ₱60,000: ₱30,000 cash +
  ₱30,000 card) is saved once, with one invoice number. Each payment row
  has its own amount, payment type (required) and reference no.; up to 5
  payments. The card fee is worked out on the card part only; the Day end
  shows each payment under its own method. "Paid in full" on the first row
  fills in what the other rows leave. The total can't be more than the
  amount due. A saved visit's payments are still added in its Payments
  panel.
- **HMO billing: search and pages.** A search box (patient, HMO, company,
  account no., LOA, "LOA pending", procedure, visit ID, billing no.) and
  page-by-page lists (10 / 25 / 50 / 100 per page) for the preview lines and
  the saved billings. Searching only narrows what is shown: Generate
  billing still takes every line of the range, and says so.
- **Remove / unlock / check pop-ups in the app's own style** (Transactions
  list and the visit page) instead of the browser's plain box: what is being
  removed (patient, date, procedure, total, invoice), a red Remove button,
  Cancel focused by default, Esc to close.
- **Search on the Commission report**: type a patient, visit ID, dentist,
  branch, procedure, HMO or rate; every word must match. The totals and the
  Excel / CSV downloads follow the search.
- **"Software"** in the expense Particulars (categories).

### Changed

- **Add transaction: the payment type is required when an amount is
  received** ("Payment received now"). Checked on screen and by the server;
  with no amount, it can still be left blank.
- **Add / Edit transaction: a refused save lists what is missing.** Above
  the Save button: "Please complete or fix these fields before saving:"
  with each field by name and what's wrong (e.g. "Payment type — Choose the
  payment type for the amount received", "Procedure 2 · Price — ..."), for
  checks on screen and on the server alike. The fields stay outlined in red.
- **Performance counts what was collected, not what was billed.** A
  ₱30,000 Ortho Balance paid ₱1,000 a month now shows ₱1,000 in each month
  it is paid (by payment date), not ₱30,000 in the month it was billed. The
  leaderboard, Sales over time, per-procedure and per-patient tables now
  show **Collected**. Each payment is shared over its visit's procedures by
  price. Commission is unchanged (still saved on the billed price).
- **Signed out after 2 hours without activity** (was 30 minutes). The
  "Stay signed in" box still appears 5 minutes before the end, and a
  sign-in still lasts at most 12 hours in total.
- **Nobody can type a procedure that isn't on the price list**, owners and
  admins included (the "Type a procedure not on the price list" privilege
  from 0.12.0 is removed). Add a missing procedure under Transactions →
  Procedures first. Old visits with such a name can still be edited.

### Mobile: everything fits the screen

- Checked every page at the smallest phone width (320 px): nothing scrolls
  sideways any more.
- **Transactions** shows one card per visit on phones (patient, date,
  dentist, procedure, amount, balance, the Branch / HQ checks and the ⋯
  menu); the table comes back from tablet width.
- Patients, Expenses, Procedures, Recalls, Payment methods, Users,
  Branches, Deleted items, the visit's procedure lines, the Commission
  report and Performance tables turn into labelled cards on phones.
- Pagination drops the First / Last buttons on phones; the HMO billing
  filters stack.
- The Day end and HMO billing sheets and the commission rate grids stay as
  wide tables you can swipe sideways inside their box (they are sheets).

### To do once, after deploying

- Commissions → **Recalculate all commissions** (the procedure VAT types
  were set by SQL on 17 Dec). This also takes the commission off HMO
  consultations saved before 0.11.0 (Tan, Maderazo, Tolosa, Salarda...).

## 0.12.0 — 2026-12-01

Monthly collected sales, totals on the Transactions list, and procedures picked from the price list.

### Added

- **Month picker on the Overview.** Pick any earlier month: every card (and
  the Quarterly / Annual views) shows that month, quarter or year, by branch.
  "Back to this month" returns. The "Right now" cards stay on today.
- **Collected** on the Overview: payments received in the period (by the day
  they were paid, Manila time), next to Amount paid (billed on visits) and
  Net collection.
- **Totals on the Transactions list**: visits, billed, collected and balance
  for everything the filters match (every page), with This month / Last
  month / pick-a-month buttons.
- **Procedures are picked from the price list.** A name that is not on the
  list can't be typed any more, on screen or by the server, unless the
  person has the new privilege **Type a procedure that is not on the price
  list** (owners and admins by default; Manage → Access). Old visits with
  such a name can still be edited.

### Unchanged (checked)

- Commission is still worked out on the full billed price when the visit is
  saved, whether it is paid in full, partly or not yet, and whatever its
  status (clinic decision, 1 Dec 2026).

## 0.11.0 — 2026-11-27

VAT or Non-VAT chosen per procedure, no commission on HMO consultations, a fixer for procedures not on the price list, installable phone app, and mobile fixes.

### Added

- **VAT 12% / Non-VAT choice on the price list** (Transactions → Procedures →
  Add or Edit). A new procedure starts from the name rule (Consultation, Oral
  Prophylaxis, Temporary Filling, Permanent Filling and Simple Tooth Extraction
  Non-VAT; the rest VAT) and can be switched before saving.
- **Commission follows the chosen VAT type.** Changing a procedure's VAT type
  recalculates the commission on its saved lines (checked visits included) and
  says how many changed; it is logged in the audit trail under Commissions
  ("Procedure VAT type changed"). Receipts already issued keep their VAT.
  New lines take the procedure's VAT type; lines not linked to the price list
  still follow the name rule.
- **No commission on an HMO-paid Consultation** (clinic rule). The Rate column
  shows "None (HMO consultation)". A cash Consultation still earns; "TMJ
  Consultation" and other named consultations are not affected.
- **Procedures not on the price list** (Commissions page): procedure names
  typed on visits with a dentist that are not on the price list ("Loss
  Bracket", "Ortho Balance"...) earned ₱0 with "No rate set". Each name is
  listed with its lines and total, a close match is suggested ("Loss Bracket"
  → "Lost Bracket"), and **Link** links every line with that name, works out
  its commission and logs it. The receipt keeps the name as typed.
- The Commission report's Rate column says why a line has no rate: "Not on
  the price list", "Dentist has no account", "Dentist has no tier" or "No
  rate set" (the tier has no rate for that procedure).
- The visit form warns when a procedure typed is not on the price list (it
  earns no commission).
- **Install as a phone app** (Android: Chrome → Install app; iPhone: Safari →
  Share → Add to Home Screen). Opens full screen on Overview, with shortcuts to
  Queue, Transactions and Day end, and an offline page. No patient or money
  data is stored on the phone.

### Fixed

- Overview "Payment methods" and "Expenses by category": the legend no longer
  squeezes on narrow cards (donut above, legend below); one line per label.
- Payment methods with different capitals ("maxicare" / "Maxicare") are one
  slice; a blank method shows "No payment method yet".
- Procedures page no longer scrolls sideways on phones; no zoom on iPhone when
  typing; content clears the notch and home bar.

### To do once, before deploying

- Run `scripts/sql/2026-11-procedure-vat-types.sql` in Neon (staging, then
  production): it sets the stored VAT types to the clinic rule. The app now
  uses the stored value, and some old procedures (Ortho Adj, RCM, Lost Bracket)
  are stored as Non-VAT. Then `yarn db:recalc-commissions --dry-run`, check,
  and run it without `--dry-run`.

## 0.10.0 — 2026-11-24

Commission fixes from the clinic's review, commission audit trail, and a searchable, paged audit trail.

### Changed

- **A rate change applies to every saved visit at once**, checked and approved
  visits included (clinic decision). Saving a rate, changing a dentist's tier,
  removing a rate or "Remove them" recalculates the affected lines and says how
  many changed. New **Recalculate all commissions** button for changes made
  outside the page, and to run once after installing this version.
- **Commission base:** the price after discount, less withholding tax. The card
  terminal's merchant fee is no longer taken off. Net collection is unchanged.
- **HMO lines without an HMO rate** earn the procedure's regular tier (or own)
  rate instead of ₱0. This was why the second procedure (Permanent Filling) of
  HMO visits showed no commission. An HMO rate, when set, still wins; 0% set on
  purpose stays 0.
- **Commission = (collected amount − VAT) × rate.** Only Consultation, Oral
  Prophylaxis, Temporary Filling, Permanent Filling and Simple Tooth Extraction
  are Non-VAT and use the full amount (₱250 Permanent Filling at 10% = ₱25.00,
  was ₱22.32). Every other procedure, Ortho included, has its VAT taken out
  (÷ 1.12): ₱1,000 Ortho Adj by GHL card at 20% = ₱178.57 (was ₱194.40 after
  the card fee). Decided by procedure, not by the VAT type saved on a line,
  because some lines (Ortho Adj, RCM, Lost Bracket) were saved as Non-VAT by
  mistake. PWD / Senior lines, already charged without VAT, use the amount
  charged. The old "Ortho is always on the full amount" rule is gone.
- **VAT rule enforced in the app:** only Consultation, Oral Prophylaxis,
  Temporary Filling, Permanent Filling and Simple Tooth Extraction are Non-VAT;
  everything else is VAT 12%. The price list shows it from the name (no longer
  editable) and new procedure lines are saved that way, so receipts and
  commission agree. Saved visits keep the VAT they were issued with.
  `scripts/sql/2026-11-procedure-vat-types.sql` only tidies the stored values.
- **Previous transactions:** `yarn db:recalc-commissions [--dry-run]` (new) or
  the Recalculate all button recalculates every saved line with the new rules.
- **Commission report Rate column** shows the rate actually used ("10% (HMO)",
  "₱250 (HMO)", "₱70"), or **No rate set**. A flat ₱250 HMO rate no longer
  shows as "112%".
- **Edit Cleared transactions** is admin and higher by default (owner, admin,
  superuser); tick it under Users → Manage → Access & Permissions for anyone
  else. Staff no longer have it by default.
- **Unlock checked transactions** is a new tick box next to it: owners and
  admins by default, anyone else when ticked. It was superuser-only before.
  Only an owner, an admin or the superuser can tick either of the two for
  someone (also enforced on the server). Unlocking stays limited to the
  person's own clinics and removes both checks.
- **Unlock first, then edit:** nobody edits, removes, pays on, attaches to or
  moves the status of a checked visit directly any more, the superuser
  included. Unlock it (lock icon in Transactions, or Unlock on the visit
  page), then edit; the visit has to be checked again afterwards.
- Recalculation also links old lines to their procedure or dentist by name
  when they were saved before the name was on the price list / had an account.

### Added

- **Audit trail for commissions:** own rate set or removed, tier changes, tier
  rate set or removed, own rates cleared (listing what was removed), and
  recalculations, with who, when, the old and new value and how much moved.
- **Audit trail page:** search box, pages (10/25/50/100 rows) and a
  **Commissions** filter.
- Help: how a commission is worked out; who can edit a Cleared visit.

### Needs

- No SQL. After installing, run `yarn db:recalc-commissions --dry-run`, then
  `yarn db:recalc-commissions` (or press **Commissions → Recalculate all
  commissions**) once. See `docs/COMMISSION_FIXES_v0.10.0.md` for the data fixes the clinic
  needs to make (Doc Anna's ₱250 override, "Lost" vs "Loss" Bracket, missing
  rates).

## 0.9.1 — 2026-11-23

### Changed

- **Audit trail moved to the profile menu.** Click your name (top right) and choose
  Audit trail; on a phone it is in the menu panel. It has its own page
  (`/cashflow/audit`) with the same Everything / Visits / Payments / Status /
  Patients filters, and is shown only to people with the audit privilege. The
  "Audit" tab on Transactions is gone, and old links to it open the new page.
- The profile menu now opens above the page content, so Sign out is never hidden
  behind a search box or table.
- Help tells people where the audit trail is.

## 0.9.0 — 2026-11-12

HMO details: the patient's company, the HMO name and the account number, on the patient and on each visit.

### Added

- **Patient's company** on every HMO a patient has (the company the patient works
  for, not the HMO). Edit patient has three fields per HMO: HMO name, HMO account
  number and Patient's company; the profile lists the three; patient search also
  finds the patient by company.
- **Visit form:** choosing an HMO as the payment method shows an "HMO details" box
  (HMO name, Patient's company, HMO account number) filled in from the patient.
  What is left there is saved with the visit and shown again when the visit is
  edited. An HMO the patient's profile does not have yet is added to the profile;
  nothing the profile already has is overwritten.
- **Day end** (screen, Excel and CSV) and the **HMO billing sheet** (screen, print,
  Excel and CSV) have a "Patient's company" column next to the account number. A
  saved billing keeps the company as it was when the billing was made.
- Help explains the new details.

### Needs

- Run `scripts/sql/2026-11-patient-hmos.sql` again (safe to repeat): adds the
  company to the patient's HMOs and creates `invoice_hmo_details` and
  `hmo_billing_employers`. Until then everything keeps working and the screens
  say which script to run; the company simply cannot be saved yet.

## 0.8.0 — 2026-11-12

Overview: four "Right now" cards for the front desk, the Branch manager and Headquarters.

### Added

- **Waiting times:** who is waiting at Arrived, On-going and For Payment right now,
  with the longest wait in each step; the average time in each step for today and
  the last 30 days (the same figures as the Queue page); open visits left over from
  an earlier day are counted apart so they don't distort "longest". Links to the Queue.
- **Outstanding balances:** what patients still owe on visits at For Payment or
  Cleared, with the number of visits, the age of the oldest unpaid visit and a split
  by age (up to 7 days, 8 to 30 days, over 30 days). The HMO's share is not counted.
  Never more than the visit's own balance on the Transactions page.
- **Approval progress** (only for people with the Branch manager or Headquarters
  check): finished visits to check, waiting for Headquarters, and approved, for the
  period picked in "Viewing by", with the count waiting more than 2 days. Each
  number opens the Transactions list already filtered. Explains itself when the
  check SQL scripts have not been run.
- **HMO receivables:** what the HMOs still owe for the period, as "not billed yet"
  and "billed, waiting for payment", per HMO, plus the open visits waiting for an
  LOA number. Explains itself when the HMO billing SQL script has not been run.
- Everything is limited to the person's own clinics, like the rest of the Overview.
- Help explains the four cards.

### Notes

- Waiting times and balances are always "right now". Approval progress and HMO
  receivables follow the "Viewing by" picker (month, quarter, half-year, year).
- Visits from before checking was introduced count as "To check" until ticked.
- No new SQL to run; the cards use the tables from earlier updates and say so when
  one is missing.

## 0.7.0 — 2026-11-12

Patients can have several HMOs, shown as a list on the profile.

### Added

- **HMO details on the patient profile:** a section listing every HMO the patient
  has, with the company name and the HMO account number. It is always shown; a
  patient with none reads "No HMO on file".
- **A list of HMOs per patient** (up to 10, each with its own account number).
  Edit patient has an HMO list with + Add HMO and Remove. The same company
  cannot be listed twice, and an account number needs its company.
- Search finds a patient by any of their HMOs' company or account number.
- Merging patients keeps the kept patient's HMOs and adds the ones they didn't have.

### Changed

- **HMO billing and Day end use the account number of the HMO on the visit**, not
  just the patient's first HMO. If the patient has no entry for that company the
  number is left blank rather than showing another HMO's number.
- The first HMO of the list is also kept in the patient's older single HMO fields,
  so everything that read them keeps working.

### Needs one step

- Run `scripts/sql/2026-11-patient-hmos.sql` once in the Neon SQL Editor (new table
  `patient_hmos`; current HMOs are copied into it). Until then each patient keeps
  one HMO and the edit form says so.

## 0.6.1 — 2026-11-12

Users: peers can edit peers, and only admins and above manage users.

### Changed

- **An owner can now manage other owners, and an admin can manage other admins**
  (Users -> Manage: details, role, clinics and privileges), as well as everyone
  below them. An admin still cannot manage an owner; the superuser manages
  everyone. Nobody manages their own access, and the privilege rule stays: you
  can only give a privilege you hold yourself.
- **Removing an account and resetting a password stay stricter:** a person at your
  own level can be edited but not removed, and their password is not reset from
  here (an owner cannot remove or reset another owner, an admin cannot remove or
  reset another admin). The Remove button is hidden in those cases.
- **Only an admin, an owner or the superuser can manage users.** Before, a
  dentist or staff member who had "Manage users" ticked was treated as an admin on
  the Users and Manage screens. Now the Users menu entry is hidden for them, the
  pages send them away, and every user action refuses them.
- Help and the Users page text describe the new rules.

## 0.6.0 — 2026-11-12

Two approvers for the daily check: Branch manager, then Headquarters.

### Added

- **Two checks per visit, always in this order.** First the **Branch manager**
  ticks a Cleared visit (as in 0.5.0: it is locked from that moment). Then
  **Headquarters** ticks it, and that is the last check. Headquarters cannot tick
  a visit the Branch manager has not checked, and cannot be the person who gave
  the Branch check on that visit (the superuser is exempt). Both are enforced on
  the server, not only on screen.
- **Two columns in Transactions: Branch and HQ.** Branch shows the tick box or
  the lock; HQ shows a dash (waiting for the branch), "Waiting" (checked by the
  branch), a tick box (for people who may give the HQ check) or a blue tick
  (approved). Each has its own select-all and its own confirm bar, and the
  tooltip says who checked and when.
- **Two privileges, plain tick boxes** under Users -> Manage -> Access &
  Permissions: **Check transactions: Branch manager (first check)** (the old
  "Check transactions", same key, so nobody's ticks change; owners and admins by
  default) and **Check transactions: Headquarters (second check)** (owners by
  default; give it to anyone, or take it from an owner). Both are marked
  sensitive in the access review.
- **Filters:** To check (Branch), Waiting for HQ, Approved by HQ.
- **Visit page banner** shows both approvals with who and when, and an
  **Approve as Headquarters** button for people who may.
- Audit trail entry "Visit approved by Headquarters"; "Visit checked and locked"
  is now labelled (Branch manager).
- Run `scripts/sql/2026-11-transaction-hq-checks.sql` in Neon (one new table,
  nothing existing changes; safe to run twice). Until it is run the Branch manager
  check works as before and the HQ column says it isn't set up.

### Changed

- **Unlocking (superuser only) removes both checks.**
- Existing checks from 0.5.0 stay as Branch manager checks and now wait for
  Headquarters.
- The owner role is no longer exactly the admin's defaults: it also has the
  Headquarters check.
- The role is still called Admin on screen (no rename).

## 0.5.2 — 2026-11-12

Queue: quick filters next to the search bar.

### Added

- **Quick filters on the Queue**, under the search box: a **Dentist** list
  (everyone on the board, plus "No dentist yet"), and three buttons with a count
  each: **Has balance due**, **LOA pending** and **Earlier visits** (unpaid visits
  carried over from a previous day). They combine with each other and with the
  search; **Clear search and filters** puts everything back. Like the search, they
  stay when the board refreshes itself, and they look through the whole Cleared
  column, not only its first 20 cards.

### Notes

- No database change and no SQL to run.

## 0.5.1 — 2026-11-12

Queue: easier to find a visit on a busy day.

### Added

- **Search bar on the Queue.** Type a patient, a procedure, a dentist or a clinic
  and the cards that do not match hide at once, with no reload. Several words
  work together in any order ("maria filling"); capitals and accents do not
  matter. Each column shows how many matched ("3 of 48"). **Clear** or the Esc key
  empties the search. What you typed stays when the board refreshes itself.
- **Scrolling columns.** Each column has a fixed height and scrolls on its own,
  so a day with 100 to 200 visits no longer makes one endless page.
- **Cleared column starts with 20 cards** and a **Show more** button for the
  rest. A search always looks through all of them.

### Notes

- No database change and no SQL to run.

## 0.5.0 — 2026-11-11

Daily check of transactions, with a lock.

### Added

- **Daily check (tick box).** In Transactions, an owner or admin (or anyone given
  the new privilege **Check transactions**) ticks the visits that are done and
  correct, then presses **Check and lock**. Only a Cleared visit can be ticked,
  and only in the person's own clinics. Select-all on the page is there for a
  busy day; one confirmation covers the whole selection.
- **A checked visit is locked.** Nobody except the superuser can edit it, remove
  it or its lines, record or remove a payment, attach or remove a file, or move
  its status. The superuser can still do all of that, and can **unlock** a visit
  (lock icon in the list, or Unlock on the visit page). Unlocking is the only way
  back; admins and owners cannot. Enforced on the server, not only on screen.
- **Each procedure line has its own check** (stored per line), the list shows a
  visit as one row, so ticking a row checks all of its lines. Any checked line
  locks the whole visit, because its header, payments and files are shared.
- **To check / Checked buttons** above the list, a lock icon with who checked and
  when (hover), a banner on the visit page, and audit-trail entries "Visit
  checked and locked" and "Visit unlocked".
- New privilege **Check transactions** (Visits & Queue). Owners, admins and the
  superuser have it; give it to another person (for example a branch manager)
  under Users -> Manage. It is marked as sensitive in the access review.
- Run `scripts/sql/2026-11-transaction-checks.sql` in Neon (one new table, nothing
  existing changes). Until it is run the app works as before and the list says
  checking isn't set up.

### Changed

- **Queue:** the Cleared column's note says Cleared visits are gone at the end of
  the day (Manila time). Open visits stay until Cleared. The rule is now one
  tested function.
- Renaming a patient no longer changes the name on checked visits; merging a patient
  that has checked visits needs the superuser. The old backfill and merchant-fee
  scripts skip checked visits.

## 0.4.3 — 2026-11-11

Day end report: the HMO amount now has a value.

### Fixed

- **The HMO amount was blank (0.00) on the Day end report.** An HMO pays the
  clinic later, so an HMO visit has no payment on its day and the report only
  counted payments. Now an HMO visit with no payment shows the HMO as its
  payment type with the amount billed to the HMO (and the note "Billed to the
  HMO"), instead of "No payment recorded". That amount is counted in the HMO's
  own column of the breakdown (Maxicare, Intellicare, Asiancare, an added HMO,
  ...), in the **HMO** figure at the top, in Total collected and in Net
  collection. "Cash in hand" (collected without HMO) is unchanged.
- A visit paid partly in cash and partly through an HMO shows both: the cash in
  the cash column and the HMO share in the HMO column. A visit with two HMOs is
  split by company. When an HMO pays later (an HMO payment recorded on another
  day), that day's report shows the amount received. The same money is never
  counted twice on one report.
- Applies to the screen, the Excel file and the CSV. No database change.

## 0.4.2 — 2026-11-11

Payment methods can now be added by owners and admins.

### Added

- **Asiancare** is now a built-in HMO payment method. It can be chosen on visits
  and payments, has a price column for every procedure (set the prices under
  Procedures), appears in HMO billing and the filters, and already had its Day
  end column.
- **Payment methods** tab (Transactions → Payment methods) for people with the new
  privilege "Add and hide payment methods" (owners, admins and the superuser by
  default; it can be given to anyone under Manage). Add an HMO / insurance or an
  "other" method (card machine, e-wallet, bank). A new HMO gets its price column,
  HMO billing entry, Day end column and the dentist's HMO commission rate; an
  "other" method behaves like Cash. A method can be hidden from new visits (old
  visits keep it) and removed only while it has never been used. Names can't be
  changed once added, and the same name can't be added twice (capitals ignored).
  Every change is written to the audit trail.
- Run `scripts/sql/2026-11-payment-methods.sql` in Neon to turn adding on (one new
  table, nothing existing is changed). Until then the built-in methods work as before.

### Changed

- The list of payment methods is no longer fixed in the code: forms, filters,
  price lists, Day end and HMO billing all read the built-in list plus the added
  methods.
- Day end: a name that merely starts with "pos" (for example a new HMO called
  "Posh Dental") is no longer mistaken for a POS card machine.

## 0.4.1 — 2026-11-10

Deleted items housekeeping and an access review. No database changes.

### Added

- **Count badge on Deleted items.** The superuser sees the number of items
  waiting on the avatar and next to "Deleted items" in the profile menu (desktop
  and mobile), so a deletion is noticed without opening the page.
- **30-day retention.** Deleted items are removed for good 30 days after they
  were deleted (restored records, which are empty, 30 days after restoring), so
  deleted photos do not fill the database. The clean-up runs by itself when
  something is deleted and when the superuser opens Deleted items (at most once an
  hour), is written to the audit trail ("Deleted items cleaned up"), and has an
  optional daily route, `/api/cron/purge-deleted`, which stays switched off until
  a `CRON_SECRET` is set. The page shows the days left for each item and a red
  warning when any will go within 7 days.
- **Access review** (Users → "Access review: who has extra privileges", for
  owners, admins and the superuser; each sees only the people they manage). Lists
  every person's extra and removed privileges beyond their role, their clinics and
  when/by whom their access was last changed, with sensitive extras in red and
  people with exceptions first. Can be printed or saved as PDF.
- Help: "What are extra privileges?".

## 0.4.0 — 2026-11-10

Roles, per-user access and deleted items.

### Added

- **Owner role.** Owners sit above admins: same controls as an admin, and they
  can also manage and reset admins. Several owners are allowed. Only the
  superuser can create or change an owner.
- **Manage a user** (Users → Manage): a screen with three tabs, like the staff
  details form: **Personal Information** (name, e-mail), **Access & Permissions**
  (role, authorized clinics and 24 grouped privilege checkboxes) and **Account
  Settings** (reset password, remove account).
- **Per-user privileges.** The role gives default ticks; each can be switched on
  or off for one person (only the differences are stored, so a later change to a
  role default still reaches everyone who was not customized). *Extra* /
  *removed* markers show what differs; *Reset to role defaults* clears it. You
  can only give privileges you hold yourself, and nobody changes their own access.
- **Several clinics per person.** Dentists and staff can be ticked for more than
  one clinic. They save visits only under, and see the Queue, Day end, HMO
  billing and Overview only for, their own clinics (home clinic first).
- **Deleted items** (superuser only, `/cashflow/trash`, opened from the
  avatar/profile menu, not the top navigation). Deleting a visit,
  procedure line, payment, expense or attached file by an owner or admin now
  moves it here instead of destroying it; it no longer counts in any report.
  The superuser can **Restore** it exactly as it was (payments and files
  included) or **Delete permanently**. Restores are checked first (the visit it
  belongs to still exists, a reused invoice number is flagged) and never leave
  half a visit behind.

### Changed

- Every admin-only check now uses a privilege, so what a person can do follows
  their ticks (visits, payments, files, expenses, reports, rates, targets, users,
  clinics).
- The superuser is no longer listed on the Users screen.
- **CSV import is owner/admin only by default** (it can be given to anyone on
  the Manage screen).
- Admins and owners work in every clinic; non-admins with several clinics start
  on their home clinic.

### Database

Run `scripts/sql/2026-11-roles-permissions-trash.sql` in the Neon SQL Editor
**before** starting this version: first STEP 1 (adds the `owner` role) on its
own, then STEP 2 (three new tables; existing users keep their clinic).

## 0.3.0 — 2026-11-10

Commission update: editable rates and transferred patients.

### Added

- **Transferred patients (50 / 50).** The visit form has a new optional field,
  **Transferred to dentist**. The commission of every procedure on that visit
  is worked out once, at the **main dentist's** rate (their tier, or their own
  rate), and then split: 50% to the main dentist and 50% to the dentist the
  patient was transferred to. The two halves always add up to exactly the
  commission (an odd centavo goes to the transferred dentist).
- The **Commission report** (screen, Excel and CSV) lists a transferred line
  twice, once per dentist, with a new **Note** column
  ("50% — shared with …" / "50% — transferred from …"). The net collection is
  divided the same way, so totals are never counted twice; the Rate column
  still shows the main dentist's rate on both lines.
- **Performance** counts the transferred dentist's half in their commission
  (leaderboard, monthly / quarterly / annual, procedure breakdown) and lists
  the patient under them. Sales stay with the main dentist.
- The edit history (audit trail) records changes to "Transferred to dentist".
- Help page: new "Commission" section.

### Changed

- **Commissions page: editable grids.** The tier table is now one grid with
  every procedure down and Tier 3 / 2 / 1 across: click a rate to change it in
  place (Enter saves, Esc cancels), click a dash to set one. *More* opens the
  flat peso value (X-rays) and the HMO rate; *Also set* applies the same rate
  to other tiers in one save. A procedure search box finds a row quickly.
- **One person's own rates** is a second grid: choose a dentist (or staff
  member for a bonus), see the tier rate next to their own rate, and change or
  remove their own rate per procedure. It replaces the old "Set a commission
  rate" form and list.
- Saving a cell shows a spinner and cannot be pressed twice.

### Database

Run `scripts/sql/2026-11-commission-transfer-split.sql` in the Neon SQL Editor
**before** starting this version (adds three columns to `transactions`; nothing
existing is changed). Then, optionally, `yarn db:backfill-links` to re-price
saved visits after rate changes.

## 0.2.0 — 2026-11-09

HMO billing and a cleaner Day end report.

### Added

- **HMO billing tab** under Transactions (`/cashflow/hmo`). Pick an HMO, a
  branch and a cut-off date range, see every HMO procedure line in range with
  its total, then press **Generate billing**.
- **Auto-generated billing number** per branch per year, e.g.
  `HMO-MAR-26-0001` (HMO – branch code – 2-digit year – running number).
- **Cut-off date** (free From / To dates, both days included, up to one year).
- **Billing fields on every row:** HMO company, patient, HMO account #, LOA #,
  LOE #, procedure, tooth # and amount. A line with no LOA shows "LOA pending"
  and is still counted.
- **Total amount of billing**, plus line, patient and LOA-pending counts.
- **Downloads:** Print / Save as PDF (print-ready A4 page), Excel (.xlsx) and
  CSV, all named `<billing number>_<HMO>`.
- **Saved billings list** and a saved-billing page (frozen copy of the rows).
- **No double billing:** a line already on an active billing is left out of
  the next one (enforced by the database, safe against two people clicking at
  once). An admin can **void** a billing to release its lines.
- Audit trail entries for `hmo_billing.created` and `hmo_billing.voided`.
- **Loading states for documents:** Generate billing and Void show a spinner
  ("Generating billing…") and cannot be pressed twice; Excel and CSV buttons on
  HMO billing, Day end and the Commission report show a spinner ("Preparing…")
  while the file is built and show an error next to the button if it fails;
  the print page shows a spinner while it loads and while the PDF dialog opens.
- Help page: new "HMO billing" section and the app version.

### Changed

- **Day end is one table.** HMO details sit on the same row as the payment
  or visit: HMO, HMO account #, LOA #, LOE #, tooth # and HMO billed (after
  the clinic's original columns, in the screen, Excel and CSV). There is no
  separate HMO summary or HMO list any more; the breakdown by payment method
  and the totals remain, plus a "billed to HMOs" figure. A visit with several
  procedures is one row (LOA and tooth numbers joined), and the billed amount
  is counted once per visit.

### Removed

- **Expenses are no longer part of the Day end report** (page, totals, Excel
  and CSV). Expenses are still recorded and listed under the Expenses tab.

### Database

- Run `scripts/sql/2026-11-hmo-billings.sql` once in the Neon SQL Editor
  (adds `hmo_billings`, `hmo_billing_lines`, `hmo_billing_counters`; safe to
  run twice). Until it is run the tab shows a notice and Generate is disabled.

## 0.1.0

Everything built before versioning started: transactions and visits, patients,
queue, payments and merchant fees, commissions (tier and individual rates),
branches and branch policy, users and permissions, password management,
attachments, recalls, expenses, Day end report, audit trail. See
`docs/IMPLEMENTATION_UPDATES.md`.
