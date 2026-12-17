import type { StaffBonusRow } from "@/lib/db/transactions";

const currencyFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
});

export function StaffLeaderboardTable({ rows }: { rows: StaffBonusRow[] }) {
  if (rows.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-zinc-300 px-6 py-10 text-center text-sm text-zinc-500 dark:border-zinc-700 dark:text-zinc-400">
        No bonus rates set yet, or no transactions recorded by a staff
        account with a rate for that procedure. Set rates on the
        Commissions page.
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="stack-mobile w-full md:min-w-[560px] text-left text-sm">
        <thead className="bg-zinc-50 text-xs uppercase tracking-wide text-zinc-500 dark:bg-zinc-900 dark:text-zinc-400">
          <tr>
            <th className="px-4 py-3 font-medium">Rank</th>
            <th className="px-4 py-3 font-medium">Staff</th>
            <th className="px-4 py-3 text-right font-medium">Net collection</th>
            <th className="px-4 py-3 text-right font-medium">Bonus</th>
            <th className="px-4 py-3 text-right font-medium">Transactions</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((row, index) => (
            <tr key={row.staffUserId} className="text-zinc-700 dark:text-zinc-300">
              <td className="whitespace-nowrap px-4 py-3">
                {index === 0 ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                    #1
                  </span>
                ) : (
                  `#${index + 1}`
                )}
              </td>
              <td className="whitespace-nowrap px-4 py-3 font-medium text-zinc-900 dark:text-zinc-50">
                {row.staffName}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                {currencyFormatter.format(row.netCollection)}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                {currencyFormatter.format(row.bonusAmount)}
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">
                {row.transactionCount}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
