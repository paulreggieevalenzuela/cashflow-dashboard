import type { Metadata } from "next";
import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { getAccess } from "@/lib/auth/access";
import { SessionGuard } from "@/components/auth/session-guard";
import { LegalLinks } from "@/components/legal/legal-shell";
import { CashflowNav } from "@/components/cashflow/cashflow-nav";
import { getBranchPolicy } from "@/lib/auth/branch-policy";
import { can } from "@/lib/auth/guards";
import { managerRoleOf } from "@/lib/auth/permissions";
import type { UserRole } from "@/lib/cashflow/user-schema";
import { BranchPolicyProvider } from "@/components/cashflow/branch-policy-context";
import { CapabilitiesProvider } from "@/components/cashflow/capabilities-context";
import { StackedTables } from "@/components/cashflow/stacked-tables";
import { PaymentMethodsProvider } from "@/components/cashflow/payment-methods-context";
import { getCustomPaymentMethods } from "@/lib/cashflow/payment-methods";
import { countDeletedItems } from "@/lib/db/deleted-items";
import { countOpenVisits } from "@/lib/db/visit-status";
import { countActionableResetRequests } from "@/lib/db/password-requests";
import { RouteFocusManager } from "@/components/navigation/route-focus-manager";

export const metadata: Metadata = {
  title: {
    template: "%s | ADT Dental Clinic",
    default: "ADT Dental Clinic",
  },
};

export default async function CashflowLayout({ children }: { children: ReactNode }) {
  // Second layer of the password rules (the proxy is the first): a sign-in the
  // server no longer accepts ends here, and a person who still has to choose
  // their own password can't see anything else. Pages, actions and API
  // routes repeat the check through auth(), so this is never the only guard.
  const access = await getAccess();
  if (access.status === "revoked") redirect("/session-ended");
  if (access.status === "must_change") redirect("/change-password");
  const session = access.status === "ok" ? access.session : null;

  // The role as the person is known (an owner or the superuser counts as
  // "admin" in the session, but their own title is shown in the menu).
  const role: UserRole = session?.user.isSuperuser
    ? "superuser"
    : session?.user.isOwner
      ? "owner"
      : (session?.user.role ?? "staff");
  const displayName = session?.user.name ?? session?.user.email ?? "";
  const email = session?.user.email ?? undefined;
  const branchPolicy = await getBranchPolicy(session);
  const [openVisits, resetRequests, deletedCount] = await Promise.all([
    session
      ? countOpenVisits(branchPolicy.branchId)
      : Promise.resolve(null),
    can(session, "user.manage") && session && managerRoleOf(session.user)
      ? countActionableResetRequests(managerRoleOf(session.user) ?? "admin")
      : Promise.resolve(0),
    // Only the superuser sees Deleted items, so only they pay for the count.
    session?.user.isSuperuser ? countDeletedItems() : Promise.resolve(null),
  ]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-amber-50/40 via-white to-sky-50/50 dark:from-zinc-950 dark:via-zinc-950 dark:to-zinc-900">
      {/* `relative` gives the mobile nav panel (rendered by CashflowNav,
          `absolute inset-x-0 top-full` below `md`) something to anchor to,
          so it overlays the page instead of pushing content down. */}
      <header className="relative z-30 border-b border-zinc-200 bg-white/80 backdrop-blur-sm print:hidden dark:border-zinc-800 dark:bg-zinc-950/80">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          {/* White chip behind the logo regardless of light/dark mode — the
              logo art has a black outline that would disappear against the
              header's dark:bg-zinc-950 background otherwise. */}
          <span className="inline-flex items-center rounded-lg bg-white px-2 py-1.5 shadow-sm ring-1 ring-zinc-200">
            {/* eslint-disable-next-line @next/next/no-img-element -- static
                brand asset from /public, not worth next/image's overhead here */}
            <img src="/logo-wordmark.png" alt="ADT Dental Clinic" className="h-8 w-auto sm:h-9" />
          </span>
          <CashflowNav
            role={role}
            permissions={session?.user.permissions ?? []}
            isSuperuser={Boolean(session?.user.isSuperuser)}
            deletedCount={deletedCount}
            displayName={displayName || undefined}
            email={email}
            openVisits={openVisits}
            resetRequests={resetRequests}
          />
        </div>
      </header>

      {/* Moves focus here after every client-side route change so screen
          reader users get an announcement — see RouteFocusManager. */}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-6 sm:py-8 print:max-w-none print:p-0"
      >
        <CapabilitiesProvider permissions={session?.user.permissions ?? []}>
          <PaymentMethodsProvider methods={[...getCustomPaymentMethods()]}>
            <BranchPolicyProvider value={branchPolicy}>{children}</BranchPolicyProvider>
          </PaymentMethodsProvider>
        </CapabilitiesProvider>
      </main>
      <footer className="mx-auto max-w-6xl px-4 pb-8 sm:px-6 print:hidden">
        <LegalLinks />
      </footer>
      <RouteFocusManager />
      <StackedTables />
      {/* 30-minute login: quiet extension while in use, the 5-minute
          "Stay signed in" pop-up, and sign-out on expiry. */}
      {session && <SessionGuard session={session} />}
    </div>
  );
}
