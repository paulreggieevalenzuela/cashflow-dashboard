import { and, isNull, ne, sql } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { procedures, transactions } from "@/lib/db/schema";

/**
 * Procedure names on saved visit lines that are not on the price list
 * ("Loss Bracket", "Ortho Balance", ...). Such a line has no procedure link,
 * so no commission rate applies to it and it earns ₱0. The Commissions page
 * lists the names used on lines with a dentist, so each can be linked to a
 * price-list procedure once.
 */
export type UnlinkedProcedure = {
  /** The name as typed (one spelling of it). */
  name: string;
  /** Lines with this name (any capitals / spaces). */
  lines: number;
  /** Of those, lines with a dentist (the ones that should earn commission). */
  withDentist: number;
  /** Total collected on those lines. */
  amount: number;
  firstDate: string;
  lastDate: string;
  /** A price-list procedure with a very similar name, if there is one. */
  suggestionId: string | null;
  suggestionName: string | null;
};

const keyOf = sql<string>`lower(btrim(${transactions.procedure}))`;

export async function listUnlinkedProcedures(): Promise<UnlinkedProcedure[]> {
  const [rows, list] = await Promise.all([
    db
      .select({
        key: keyOf,
        name: sql<string>`min(btrim(${transactions.procedure}))`,
        lines: sql<number>`count(*)::int`,
        withDentist: sql<number>`count(*) filter (where btrim(${transactions.dentist}) <> '')::int`,
        amount: sql<string>`coalesce(sum(${transactions.amountPaid}), 0)`,
        firstDate: sql<string>`min(${transactions.date})::text`,
        lastDate: sql<string>`max(${transactions.date})::text`,
      })
      .from(transactions)
      .where(
        and(
          isNull(transactions.procedureId),
          ne(sql`btrim(${transactions.procedure})`, ""),
        ),
      )
      .groupBy(keyOf)
      // Only names that cost a dentist commission: lines without a dentist
      // earn nothing anyway.
      .having(sql`count(*) filter (where btrim(${transactions.dentist}) <> '') > 0`)
      .orderBy(
        sql`count(*) filter (where btrim(${transactions.dentist}) <> '') desc`,
        keyOf,
      ),
    db.select({ id: procedures.id, name: procedures.name }).from(procedures),
  ]);
  return rows.map((row) => {
    const match = closestProcedure(row.name, list);
    return {
      name: row.name,
      lines: row.lines,
      withDentist: row.withDentist,
      amount: Number(row.amount),
      firstDate: row.firstDate,
      lastDate: row.lastDate,
      suggestionId: match?.id ?? null,
      suggestionName: match?.name ?? null,
    };
  });
}

/**
 * Links every unlinked line whose procedure name matches `name` (ignoring
 * capitals and outer spaces) to a price-list procedure. The name on the
 * line, and so its receipt, is left as it was. Returns how many lines were
 * linked; the caller recalculates their commission.
 */
export async function linkUnlinkedProcedure(
  name: string,
  procedureId: string,
): Promise<number> {
  const key = name.trim().toLowerCase();
  if (!key) return 0;
  const linked = await db
    .update(transactions)
    .set({ procedureId })
    .where(and(isNull(transactions.procedureId), sql`${keyOf} = ${key}`))
    .returning({ id: transactions.id });
  return linked.length;
}

function normalize(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Edit distance (insertions, deletions, changes) between two strings. */
function distance(a: string, b: string): number {
  if (a === b) return 0;
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

/**
 * The price-list procedure a typed name most likely means, or nothing when
 * there is no single clear match (a guess that could be wrong is not
 * offered; the person picks one instead):
 *
 * 1. Almost the same name: the same words apart from spacing and
 *    punctuation, or a typo or two ("Loss Bracket" → "Lost Bracket").
 * 2. Otherwise, all the words of one name are in the other: the typed name
 *    adds details ("Plastic Denture (Partial)- 4 pontics and up to Full
 *    (#UPPER, LOWER)" → "Plastic Denture - Partial 4 pontics up to full"), or
 *    leaves some out ("Ortho Balance" → "Ortho Balance (Old package)"). The
 *    candidate sharing the most words wins; a tie gives nothing.
 */
export function closestProcedure<T extends { id: string; name: string }>(
  name: string,
  list: readonly T[],
): T | undefined {
  const target = normalize(name);
  if (!target) return undefined;

  const allowed = Math.min(3, Math.max(1, Math.floor(target.length / 6)));
  let best: T | undefined;
  let bestScore = Infinity;
  let tie = false;
  for (const option of list) {
    const score = distance(target, normalize(option.name));
    if (score < bestScore) {
      best = option;
      bestScore = score;
      tie = false;
    } else if (score === bestScore) {
      tie = true;
    }
  }
  if (best && bestScore <= allowed && !tie) return best;

  const words = new Set(target.split(" "));
  let wordBest: T | undefined;
  let wordScore = 0;
  let wordTie = false;
  for (const option of list) {
    const theirs = new Set(normalize(option.name).split(" ").filter(Boolean));
    if (theirs.size < 2 && words.size < 2) continue;
    const shared = [...theirs].filter((word) => words.has(word)).length;
    const contains =
      (theirs.size >= 2 && shared === theirs.size) ||
      (words.size >= 2 && shared === words.size);
    if (!contains) continue;
    if (shared > wordScore) {
      wordBest = option;
      wordScore = shared;
      wordTie = false;
    } else if (shared === wordScore) {
      wordTie = true;
    }
  }
  return wordBest && !wordTie ? wordBest : undefined;
}
