"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";

export function Modal({
  open,
  onClose,
  title,
  description,
  size = "default",
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  /** "wide" gives long forms (like the transaction form) room to breathe;
   * "small" is for a short question (see ConfirmDialog). */
  size?: "default" | "wide" | "small";
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) {
    return null;
  }

  // Rendered through a portal straight onto `document.body` rather than in
  // place: this component can be opened from anywhere in the tree,
  // including inside the site header (see AddExpenseModal in
  // cashflow-nav.tsx). The header has `backdrop-blur-sm`, and any ancestor
  // with a `filter`/`backdrop-filter` creates a new containing block for
  // `position: fixed` descendants per the CSS spec — without the portal,
  // this modal's "fixed inset-0" overlay would be confined to the
  // header's own ~72px height instead of the full viewport, which is
  // exactly the clipped-at-the-top rendering bug this fixes.
  // The panel is centered with `my-auto` (not `items-center` on this flex
  // container): a panel taller than the screen with `items-center` is pushed
  // above the top edge where it can't be scrolled to, which cut off the top
  // of tall forms. `my-auto` centers short panels the same way but lets tall
  // ones start at the top and scroll normally.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto px-4 py-8"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="animate-modal-overlay-in fixed inset-0 bg-zinc-900/50 backdrop-blur-sm dark:bg-black/70"
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        className={`animate-modal-panel-in relative my-auto w-full ${size === "wide" ? "max-w-5xl" : size === "small" ? "max-w-md" : "max-w-2xl"} rounded-2xl border border-zinc-200/80 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-950 sm:p-8`}
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2
              id="modal-title"
              className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-50"
            >
              {title}
            </h2>
            {description && (
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                {description}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-900 dark:hover:text-zinc-300"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 20 20"
              fill="currentColor"
              className="h-5 w-5"
            >
              <path d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" />
            </svg>
          </button>
        </div>

        {children}
      </div>
    </div>,
    document.body,
  );
}
