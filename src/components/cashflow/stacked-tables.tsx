"use client";

import { useEffect } from "react";

/**
 * Tables marked `stack-mobile` turn into one card per row on phones (see
 * globals.css): each cell then shows its column name in front of it. This
 * copies every header's text onto the cells of that column (`data-label`),
 * and keeps doing so as rows change (filters, paging, edits), so a table
 * only needs the class.
 *
 * A cell is labelled only once React has hydrated it: changing server-made
 * HTML before that makes React report a hydration mismatch. Cells that are
 * not hydrated yet are tried again shortly after.
 */
export function StackedTables() {
  useEffect(() => {
    const hydrated = (node: Element) =>
      Object.keys(node).some((key) => key.startsWith("__reactFiber"));

    /** Labels one table; false when some rows weren't hydrated yet. */
    function label(table: HTMLTableElement): boolean {
      if (!hydrated(table)) return false;
      let complete = true;
      const headers: string[] = [];
      const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
      if (headRow) {
        for (const cell of Array.from(headRow.cells)) {
          const text = (cell.textContent ?? "").replace(/\s+/g, " ").trim();
          for (let i = 0; i < Math.max(1, cell.colSpan); i += 1) headers.push(text);
        }
      }
      const sections = [
        ...Array.from(table.tBodies),
        ...(table.tFoot ? [table.tFoot] : []),
      ];
      for (const body of sections) {
        for (const row of Array.from(body.rows)) {
          if (!hydrated(row)) {
            complete = false;
            continue;
          }
          let column = 0;
          for (const cell of Array.from(row.cells)) {
            const text = cell.colSpan > 1 ? "" : (headers[column] ?? "");
            if (cell.getAttribute("data-label") !== text) {
              cell.setAttribute("data-label", text);
            }
            column += Math.max(1, cell.colSpan);
          }
        }
      }
      return complete;
    }

    let scheduled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let retries = 0;
    function run() {
      scheduled = false;
      let complete = true;
      document
        .querySelectorAll<HTMLTableElement>("table.stack-mobile")
        .forEach((table) => {
          if (!label(table)) complete = false;
        });
      clearTimeout(retry);
      if (!complete && retries < 50) {
        retries += 1;
        retry = setTimeout(schedule, 200);
      } else if (complete) {
        retries = 0;
      }
    }
    function schedule() {
      if (scheduled) return;
      scheduled = true;
      requestAnimationFrame(run);
    }

    run();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      clearTimeout(retry);
    };
  }, []);

  return null;
}
