import type { Metadata } from "next";
import Link from "next/link";
import { LegalShell } from "@/components/legal/legal-shell";
import { APP_RELEASE_DATE, APP_VERSION } from "@/lib/cashflow/version";

export const metadata: Metadata = {
  title: "Help & FAQ | ADT Dental Clinic",
  description: "Answers to common questions about using the ADT Dental Clinic Cashflow system.",
};

type Faq = { q: string; a: string };
type Group = { title: string; items: Faq[] };

const GROUPS: Group[] = [
  {
    title: "Signing in",
    items: [
      {
        q: "Why was I signed out?",
        a: "To protect patient data you are signed out after 2 hours without activity, and in any case 12 hours after signing in. A \"Stay signed in\" box appears about 5 minutes before the 2 hours run out; choose it to carry on. Anything you typed but did not save is lost, so save before you step away.",
      },
      {
        q: "I forgot my password.",
        a: "Ask your branch admin to reset it for you. Do not share passwords, even with a colleague. If you cannot reach an admin, see the Contact page.",
      },
      {
        q: "My account is locked after wrong passwords.",
        a: "After 5 wrong attempts the sign-in pauses for 15 minutes. Wait, then try again with the correct password. If it still fails, ask an admin.",
      },
      {
        q: "How do I get an account?",
        a: "Accounts are created by an admin. Ask your branch admin or the clinic owner.",
      },
    ],
  },
  {
    title: "Daily work",
    items: [
      {
        q: "How do I add a patient visit to the Queue?",
        a: "Open Transactions, choose Add transaction, pick (or add) the patient, then add the procedures, dentist and payment type. The visit then appears on the Queue board.",
      },
      {
        q: "What do the visit statuses mean?",
        a: "Arrived: the patient is at the clinic and waiting. On-going: treatment is in progress. For Payment: treatment is finished and the bill is to be settled. Cleared: paid (or covered) and closed.",
      },
      {
        q: "Why can't I clear a visit?",
        a: "A visit can only be cleared when it has a procedure and a dentist, any balance is settled, and, for HMO visits, no LOA/LOE is still pending. The message on the visit says which one is missing.",
      },
      {
        q: "How do I take a partial payment or a reservation fee?",
        a: "Add the payment to the visit with the amount received. The remaining balance stays on the visit until it is settled.",
      },
      {
        q: "How are PWD or Senior Citizen discounts applied?",
        a: "Tick the discount type on the visit and enter the ID number. The system applies the discount rules. ID numbers are partly hidden from non-admin users.",
      },
      {
        q: "What does the transaction number mean?",
        a: "It is built from the date and time, the branch and a code, in the form MMDDYYHHMM-BRANCH-CODE, so each visit has a unique reference you can quote.",
      },
      {
        q: "When do Cleared visits leave the Queue?",
        a: "The Cleared column only shows visits finished today. When the day ends (Manila time) they are gone from the Queue; they stay in Transactions. Visits still waiting, with the dentist or at the cashier stay on the Queue until they are Cleared.",
      },
      {
        q: "How do I find a patient on a busy Queue?",
        a: "Type in the search box above the columns: a patient name, a procedure, a dentist or a clinic. Only the matching cards stay, and each column shows how many matched. Several words narrow it down (\"maria filling\"). Under the box are quick filters: a dentist list, Has balance due, LOA pending and Earlier visits (unpaid visits from a previous day); they work together with the search. Press Esc, Clear or Clear search and filters to see everything again. Each column scrolls on its own, and the Cleared column shows its first 20 visits with a Show more button; a search always looks through all of them.",
      },
      {
        q: "How do I remove a visit from the Queue?",
        a: "Use the remove option on the visit in the Queue board. This is for visits entered by mistake or patients who left; the change is recorded in the audit trail.",
      },
    ],
  },
  {
    title: "HMO",
    items: [
      {
        q: "What is an LOA / LOE and when is it entered?",
        a: "The LOA (Letter of Authorization) is the HMO's approval to treat the patient; the LOE (Letter of Engagement) is the equivalent used by some HMOs. The LOA number is typed on each procedure (Edit transaction): Maxicare gives one LOA per procedure; for the other HMOs tick \u201cSame LOA for all procedures\u201d to use one number, or untick it to enter one per procedure. The LOE number goes in the Payment section. Until every procedure has its LOA the visit shows as LOA pending.",
      },
      {
        q: "Why is an HMO visit not showing as paid?",
        a: "HMO visits are billed to the HMO, which pays later. They count as billed on the day and as received once the HMO pays.",
      },
      {
        q: "Where do I see how much each HMO owes?",
        a: "Open the HMO billing tab (Transactions), pick the HMO and the dates: it lists every HMO procedure with its total. Day end also shows each HMO visit on its own row with the amount billed.",
      },
      {
        q: "Where do I enter the patient's HMO company and account number?",
        a: "On the patient's profile: the HMO details section lists every HMO the patient has, each with three details: the HMO name, the patient's company (where the patient works, not the HMO) and the HMO account number. To change them, press Edit patient: use + Add HMO for another one, Remove to delete one, and Save. The first HMO in the list is the patient's main one. HMO billing and Day end use the details of the HMO the visit was billed to. The HMO names, patient's companies, account numbers and birthday can all be used to search for the patient.",
      },
      {
        q: "What happens to the HMO details when I record a visit?",
        a: "Pick the HMO as the payment method and an HMO details box appears under it: the HMO name, the patient's company and the HMO account number, filled in from the patient's profile. Correct them if they are different on this visit; what you leave there is saved with the visit. If the patient's profile has no entry for that HMO yet, it is added to the profile; details the profile already has are never overwritten. The visit's details are shown on Day end and on the HMO billing sheet.",
      },
      {
        q: "Can a patient have more than one HMO?",
        a: "Yes, up to 10, each with its own patient's company and account number. The same HMO cannot be listed twice. If the patient is merged into another record, the HMOs the kept patient doesn't have yet are added to the list.",
      },
    ],
  },
  {
    title: "Reports",
    items: [
      {
        q: "What is on the Day end page?",
        a: "One table of the day's payments and visits, with the HMO details (HMO, patient\u2019s company, account #, LOA, LOE, tooth # and amount billed) on the same row. An HMO visit shows the HMO as its payment type with the amount billed to the HMO, because the HMO pays later; that amount is in the HMO's column of the breakdown, in the HMO figure and in the total. Below are the breakdown by payment method and the totals for the branch. There is no separate HMO section and no expenses. Staff see their own branch; admins can pick a branch.",
      },
      {
        q: "What are the four cards under the numbers on the Overview?",
        a: "They show what needs attention now. Waiting times: who is waiting at each step of the Queue and for how long, plus the usual wait today and over the last 30 days. Outstanding balances: what patients still owe on visits that reached For Payment or Cleared, by age (up to 7 days, 8 to 30, over 30); the part an HMO pays is not included. Approval progress (for people who can check visits): finished visits still to check by the Branch manager, waiting for Headquarters, and approved, for the period you pick; the number waiting more than 2 days is called out, and each number opens the matching Transactions list. HMO receivables: what each HMO still owes for the period, split into not billed yet and billed but waiting for payment, plus how many open visits are waiting for an LOA number. Staff see only their own clinics. Waiting times and balances are always for right now; approval progress and HMO receivables follow the Viewing by picker.",
      },
      {
        q: "Can I download a report?",
        a: "Yes. Use the download buttons on Day end and the Transactions list for CSV or Excel files. Treat downloads as confidential and delete them when you no longer need them.",
      },
    ],
  },
  {
    title: "HMO billing",
    items: [
      {
        q: "How do I bill an HMO?",
        a: "Open Transactions, then the HMO billing tab. Pick the HMO, the branch and the cut-off dates (From and To, both days included), check the rows and the total, then press Generate billing. The billing gets its own number and can be printed or saved as PDF, or downloaded as Excel or CSV.",
      },
      {
        q: "What does the billing number look like?",
        a: "HMO, the branch code, the year and a running number, for example HMO-MAR-26-0001. The running number counts per branch per year.",
      },
      {
        q: "What is on each row?",
        a: "Visit date, patient, the patient\u2019s company, HMO account #, LOA #, LOE #, procedure, tooth # and the amount billed to the HMO. A saved billing keeps the company as it was when the billing was made. A line with no LOA shows \"LOA pending\" and is still counted in the total.",
      },
      {
        q: "Can the same line be billed twice?",
        a: "No. A line already on a billing is left out of the next one. If a billing was made by mistake, an admin can void it and its lines can be billed again.",
      },
    ],
  },
  {
    title: "Commission",
    items: [
      {
        q: "How do I change a commission rate?",
        a: "Admins open the Commissions tab. The big table has every procedure down the side and Tier 3, Tier 2 and Tier 1 across: click a percentage, type the new one and press Save (Enter also saves, Esc cancels). Click a dash to set a rate that is missing. To give one dentist a different rate for a single procedure, choose them under One person's own rates and set their own rate there; remove it to go back to the tier rate. A change is applied straight away to every saved visit of that procedure or dentist, checked and approved visits included, and a green note says how many lines changed. Every change is written to the audit trail with the old and new rate. After a fix made outside this page, press Recalculate all commissions.",
      },
      {
        q: "How is a commission worked out?",
        a: "On the procedure's price after any discount, less withholding tax if there is any. The card terminal's merchant fee is not taken off: a \u20b11,000 Ortho Adj paid by GHL card earns on \u20b11,000. In short: (collected amount \u2212 VAT) \u00d7 rate. A Non-VAT procedure uses the full amount; a VAT procedure has its 12% VAT taken out first (the amount divided by 1.12). Each procedure is set to VAT 12% or Non-VAT on the price list (Transactions → Procedures); a new procedure starts as Non-VAT for Consultation, Oral Prophylaxis, Temporary Filling, Permanent Filling and Simple Tooth Extraction and VAT for the rest, and can be changed. Changing a procedure's VAT type recalculates the commission on its saved visits; receipts already issued keep their VAT. A PWD or Senior Citizen line is already charged without VAT, so it uses the amount charged. The rate is the dentist's own rate for the procedure if they have one, otherwise their tier's rate; an own rate that only sets an HMO value keeps the tier's rate for cash. A fixed HMO peso value applies only to HMO lines worth at least that much; a cheaper HMO line earns the regular rate (a \u20b1100 Avega Temporary Filling earns 10%, not \u20b1250). No line earns more than its amount. On an HMO visit the HMO rate is used when one is set; a procedure without an HMO rate earns its regular rate. A Consultation paid by an HMO earns no commission. A line whose procedure is not on the price list earns nothing until it is linked: Commissions → Procedures not on the price list. Every procedure on a visit is worked out on its own, so a second or third procedure earns like the first. The Commission report's Rate column shows the rate used, or No rate set when the dentist has none for that procedure.",
      },
      {
        q: "Where do I see a month's collected sales?",
        a: "On the Overview, pick the month next to Viewing by. Collected is the payments received in that month (the day they were paid), Amount paid is what was billed on that month's visits, and Net collection is after card fees and tax. On Transactions, the totals above the list show the visits, billed, collected and balance for whatever the filters match; This month, Last month or a picked month set the dates in one tap.",
      },
      {
        q: "Why can't I type a procedure that isn't on the list?",
        a: "Procedures are picked from the price list so the names, prices and commissions stay right. If one is missing, ask an owner or admin to add it under Transactions \u2192 Procedures. Nobody can type a one-off name any more, owners and admins included. An old visit that already has such a name can still be edited.",
      },
      {
        q: "A patient was transferred to another dentist. How is the commission shared?",
        a: "On the visit, pick the second dentist in Transferred to dentist. The commission is worked out at the main dentist's rate for every procedure of that visit, then split 50% to the main dentist and 50% to the dentist the patient was transferred to. Both halves show on the Commission report and on Performance. Clear the field to give the whole commission back to the main dentist.",
      },
    ],
  },
  {
    title: "Roles, access and deleted items",
    items: [
      {
        q: "What are the roles?",
        a: "Superuser, Owner, Admin, Dentist and Staff. Owners and admins work in every clinic and have the same controls. Only an admin, an owner or the superuser can manage users: an admin can manage other admins, dentists and staff; an owner can manage other owners, admins, dentists and staff; the superuser manages everyone. Removing an account is stricter: nobody can remove a person at their own level. Dentists and staff work in the clinics ticked for them.",
      },
      {
        q: "How does the daily check work?",
        a: "Every visit is checked twice, in order. First the Branch manager: at the end of the day, a person with the privilege \"Check transactions: Branch manager\" (owners and admins by default) opens Transactions, ticks the Branch box on each Cleared visit that is done and correct, and presses Check and lock. The visit then shows a lock and nobody can edit it, remove it, change its payments or files, or move its status until it is unlocked. Then Headquarters: a person with \"Check transactions: Headquarters\" (owners by default) ticks the HQ box on the visits waiting for them and presses Approve. Headquarters cannot tick a visit the Branch manager has not checked, and cannot be the same person who gave the Branch check. Both privileges are tick boxes under Users, Manage, Access & Permissions, so you can give them to anyone. Use the To check, Waiting for HQ and Approved by HQ buttons above the list to see what is left. To change a checked visit, unlock it first: owners and admins can, and anyone they tick Unlock checked transactions for. Unlocking removes both checks, so the visit has to be checked again afterwards. Every check and unlock is in the audit trail.",
      },
      {
        q: "How do I change what one person can do?",
        a: "Owners and admins open Users, press Manage on the person, then Access & Permissions. The role gives a starting set of ticked privileges; tick or untick any of them for that person and press Save access. Reset to role defaults puts them back. You can only give a privilege you hold yourself, and you cannot change your own access.",
      },
      {
        q: "Which clinics can someone work in?",
        a: "Tick them under Authorized clinics on the same screen. A person with one clinic always saves under it; with several they choose among those only. The first clinic ticked is their home clinic for the Queue and Overview. Owners and admins do not need clinics ticked.",
      },
      {
        q: "I deleted something by mistake.",
        a: "Owners and admins cannot undo a delete, but nothing is lost: deleted visits, procedure lines, payments, expenses and attached files are kept in Deleted items for 30 days, and only the superuser can open it. Tell the superuser what was deleted and when, and they can restore it exactly as it was. After 30 days it is removed for good.",
      },
      {
        q: "How do I add a new HMO or payment method?",
        a: "Owners and admins: Transactions → Payment methods → type the name, choose HMO / insurance or Other, and press Add. A new HMO then needs its prices under Transactions → Procedures. A method can't be renamed, so check the spelling first. If it should no longer be used, press Hide: old visits keep it. Someone else can be allowed to do this under Users → Manage.",
      },
      {
        q: "What are extra privileges?",
        a: "Each role has a standard set of privileges. An extra privilege is one a person has on top of their role, ticked for them under Manage; a removed privilege is one their role would give but was taken away. Users → Access review lists everyone who has exceptions, with sensitive ones in red, so they can be checked now and then.",
      },
    ],
  },
  {
    title: "Mistakes",
    items: [
      {
        q: "I entered the wrong amount or patient.",
        a: "Tell an admin. Admins can edit a transaction, and every change is recorded in the audit trail with who made it and when.",
      },
      {
        q: "Where do I find the audit trail?",
        a: "Click your name at the top right and choose Audit trail. It shows who created, edited or removed visits, payments, patients and commission rates, and when. Type in the search box (a person, patient, procedure or dentist; several words narrow it down), use the buttons to look at one kind of change (Commissions shows every rate change with the old and new rate), and move through the pages at the bottom. It is for people with the audit privilege, so you won't see it if you don't have it. A visit or patient also has its own trail on its page.",
      },
      {
        q: "Who can edit a visit that is already Cleared?",
        a: "Admins and owners (and the superuser). Anyone else only if Edit Cleared transactions is ticked for them under Users, Manage, Access & Permissions; only an owner, an admin or the superuser can tick it. Once the Branch manager has checked a visit it is locked: unlock it first (the lock icon in Transactions, or Unlock on the visit page), then edit it. Unlocking is the Unlock checked transactions privilege: owners and admins have it, and only an owner, an admin or the superuser can give it to someone else.",
      },
      {
        q: "A patient was entered twice.",
        a: "An admin can merge the duplicate profiles. Visits and details are combined into one record.",
      },
    ],
  },
  {
    title: "Privacy",
    items: [
      {
        q: "Who can see patient information?",
        a: "Only signed-in clinic staff, according to their role and branch. See the Privacy Policy for details.",
      },
      {
        q: "A patient wants to see or correct their data, or I think data was exposed.",
        a: "Do not handle it alone. Contact the Data Protection Officer immediately (see Contact). Suspected breaches must be reported within 72 hours.",
      },
    ],
  },
];

export default function HelpPage() {
  return (
    <LegalShell
      title="Help & FAQ"
      showUpdated={false}
      intro="Short answers to the questions staff ask most. If yours is not here, see the Contact page."
    >
      {GROUPS.map((group) => (
        <section key={group.title} className="space-y-3">
          <h2 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">{group.title}</h2>
          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white/80 dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950/60">
            {group.items.map((item) => (
              <details key={item.q} className="group px-4 py-3">
                <summary className="cursor-pointer list-none text-sm font-medium text-zinc-900 marker:hidden dark:text-zinc-100 [&::-webkit-details-marker]:hidden">
                  <span className="flex items-start justify-between gap-3">
                    {item.q}
                    <span
                      aria-hidden="true"
                      className="mt-0.5 text-amber-600 transition-transform group-open:rotate-45"
                    >
                      +
                    </span>
                  </span>
                </summary>
                <p className="mt-2 text-sm leading-6 text-zinc-600 dark:text-zinc-300">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      ))}
      <p className="text-xs text-zinc-400">
        Cashflow version {APP_VERSION} ({APP_RELEASE_DATE}). The list of changes is in CHANGELOG.md.
      </p>
      <p className="text-sm text-zinc-500">
        Read our <Link href="/privacy" className="text-amber-700 underline underline-offset-2">Privacy Policy</Link>{" "}
        and <Link href="/terms" className="text-amber-700 underline underline-offset-2">Terms of Use</Link>.
      </p>
    </LegalShell>
  );
}
