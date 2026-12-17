"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { Modal } from "@/components/ui/modal";

export type ConfirmOptions = {
  title: string;
  /** The question or warning, under the title. */
  message?: ReactNode;
  /** What the action touches (e.g. the visit's patient, date and amount). */
  details?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** "danger" for removing or undoing something: a red button. */
  tone?: "danger" | "default";
};

/**
 * The app's own "Are you sure?" pop-up, in place of the browser's plain
 * confirm box: same look as every other dialog (Modal), works on phones,
 * and can show what is about to change.
 *
 *   const [confirm, confirmDialog] = useConfirm();
 *   if (!(await confirm({ title: "Remove this visit?", tone: "danger" }))) return;
 *   ...
 *   return <>{...}{confirmDialog}</>;
 */
export function useConfirm(): [
  (options: ConfirmOptions) => Promise<boolean>,
  ReactNode,
] {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((answer: boolean) => void) | null>(null);

  const confirm = useCallback((next: ConfirmOptions) => {
    // A second question replaces an unanswered one (answered "no").
    resolver.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const answer = useCallback((value: boolean) => {
    resolver.current?.(value);
    resolver.current = null;
    setOptions(null);
  }, []);

  const dialog = (
    <ConfirmDialog
      open={options !== null}
      options={options}
      onAnswer={answer}
    />
  );
  return [confirm, dialog];
}

function ConfirmDialog({
  open,
  options,
  onAnswer,
}: {
  open: boolean;
  options: ConfirmOptions | null;
  onAnswer: (value: boolean) => void;
}) {
  const danger = options?.tone === "danger";
  return (
    <Modal
      open={open}
      onClose={() => onAnswer(false)}
      title={options?.title ?? ""}
      size="small"
    >
      <div className="space-y-4">
        {options?.message && (
          <div className="text-sm text-zinc-600 dark:text-zinc-300">
            {options.message}
          </div>
        )}
        {options?.details && (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-4 py-3 text-sm text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
            {options.details}
          </div>
        )}
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            // The safe choice has the focus, so Enter never removes by accident.
            autoFocus
            onClick={() => onAnswer(false)}
            className="rounded-lg border border-zinc-300 px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-900"
          >
            {options?.cancelLabel ?? "Cancel"}
          </button>
          <button
            type="button"
            onClick={() => onAnswer(true)}
            className={`rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors ${
              danger
                ? "bg-red-600 hover:bg-red-700"
                : "bg-amber-600 hover:bg-amber-700"
            }`}
          >
            {options?.confirmLabel ?? "Confirm"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
