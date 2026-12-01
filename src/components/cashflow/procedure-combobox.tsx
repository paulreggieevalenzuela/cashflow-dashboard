"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";

/**
 * A searchable Procedure field: type to filter the known procedure list,
 * click/arrow-keys/Enter to pick one. Other lists using it (suppliers) can
 * also keep a typed name that isn't listed yet; for procedures a name that
 * isn't on the price list is kept as typed, as a one-off, and is not added
 * to the procedure list (see `findProcedureByName` in `db/procedures.ts`).
 *
 * `label` / `entityName` let the same control serve other short lists that
 * work the same way (the Add Expenses form uses it for suppliers).
 */
export function ProcedureCombobox({
  value,
  options,
  onChange,
  error,
  required,
  label = "Procedure",
  entityName = "procedure",
  allowCustom = true,
}: {
  value: string;
  options: string[];
  onChange: (value: string) => void;
  error?: string | null;
  required?: boolean;
  label?: string;
  entityName?: string;
  /**
   * False: only a name from `options` can be chosen. Text that matches none
   * is not kept (the field goes back to the last choice). Used for
   * procedures unless the person may type one that isn't on the price list.
   */
  allowCustom?: boolean;
}) {
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  // Stay in sync when `value` changes from outside (e.g. switching which
  // transaction is being edited) — adjusted during render, React's
  // documented pattern for resetting state when a prop changes, rather
  // than an effect (which would cause an extra cascading render).
  const [trackedValue, setTrackedValue] = useState(value);
  if (value !== trackedValue) {
    setTrackedValue(value);
    setQuery(value);
  }

  // The click-outside listener below is only re-subscribed when `isOpen`
  // flips, not on every keystroke, so it would otherwise close over a
  // stale `query` from whenever the dropdown opened. Mirroring it into a
  // ref (kept current on every render) lets that handler read the latest
  // typed text without re-subscribing constantly.
  const queryRef = useRef(query);
  const valueRef = useRef(value);
  useEffect(() => {
    queryRef.current = query;
    valueRef.current = value;
  });

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return options;
    return options.filter((option) => option.toLowerCase().includes(term));
  }, [query, options]);

  const trimmed = query.trim();
  const hasExactMatch = options.some(
    (option) => option.toLowerCase() === trimmed.toLowerCase(),
  );
  const showCreateOption = allowCustom && trimmed.length > 0 && !hasExactMatch;
  const optionCount = filtered.length + (showCreateOption ? 1 : 0);
  const noMatch = !allowCustom && trimmed.length > 0 && filtered.length === 0;

  /** What leaving the field keeps: the typed text, or (list only) the
   * matching option, else the last choice. */
  function committedText(text: string): string {
    const typed = text.trim();
    if (allowCustom || !typed) return typed;
    const match = options.find(
      (option) => option.toLowerCase() === typed.toLowerCase(),
    );
    return match ?? valueRef.current;
  }
  const committedTextRef = useRef(committedText);
  useEffect(() => {
    committedTextRef.current = committedText;
  });

  useEffect(() => {
    if (!isOpen) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        // Clicking away commits whatever was typed (free text is allowed),
        // same as a plain text field would on blur. List only: a name that
        // isn't on the list is dropped and the last choice comes back.
        const kept = committedTextRef.current(queryRef.current);
        setQuery(kept);
        onChange(kept);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen, onChange]);

  function selectOption(name: string) {
    setQuery(name);
    setTrackedValue(name);
    onChange(name);
    setIsOpen(false);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setHighlightedIndex((index) =>
        Math.min(index + 1, Math.max(optionCount - 1, 0)),
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (highlightedIndex < filtered.length) {
        const picked = filtered[highlightedIndex];
        if (picked) selectOption(picked);
      } else if (showCreateOption) {
        selectOption(trimmed);
      }
    } else if (event.key === "Escape") {
      setIsOpen(false);
      setQuery(value);
    }
  }

  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={inputId}
        className="text-sm font-medium text-zinc-700 dark:text-zinc-300"
      >
        {label}
        {required && (
          <span className="ml-0.5 text-red-500" aria-hidden="true">
            *
          </span>
        )}
      </label>
      <div ref={containerRef} className="relative">
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-invalid={Boolean(error)}
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setIsOpen(true);
            setHighlightedIndex(0);
            // Emptying the field clears the choice (and whatever was filled
            // in from it) straight away, not only when the field loses focus.
            if (!event.target.value.trim() && value) {
              onChange("");
            }
          }}
          onFocus={() => setIsOpen(true)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            // Tabbing away (keyboard): same rule as clicking away.
            if (!allowCustom) {
              const kept = committedText(query);
              if (kept !== query) setQuery(kept);
              if (kept !== value) onChange(kept);
            }
          }}
          placeholder={
            !allowCustom
              ? `Search the price list`
              : options.length > 0
                ? `Search or type a ${entityName}`
                : `Type a ${entityName} name`
          }
          className={`w-full rounded-lg border bg-white px-3.5 py-2.5 text-sm text-zinc-900 shadow-sm outline-none transition-colors placeholder:text-zinc-400 focus:ring-2 focus:ring-offset-0 dark:bg-zinc-900 dark:text-zinc-50 ${
            error
              ? "border-red-400 focus:border-red-500 focus:ring-red-100 dark:focus:ring-red-900/40"
              : "border-zinc-300 focus:border-amber-500 focus:ring-amber-100 dark:border-zinc-700 dark:focus:ring-amber-900/40"
          }`}
        />

        {isOpen && noMatch && (
          <p
            id={listboxId}
            className="absolute z-20 mt-1 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-500 shadow-lg dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
          >
            Not on the price list. Ask an owner or admin to add it.
          </p>
        )}
        {isOpen && optionCount > 0 && (
          <ul
            id={listboxId}
            role="listbox"
            className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
          >
            {filtered.map((option, index) => (
              <li key={option}>
                <button
                  type="button"
                  role="option"
                  aria-selected={option === value}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectOption(option)}
                  className={`flex w-full items-center px-3.5 py-2 text-left text-sm transition-colors ${
                    index === highlightedIndex
                      ? "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
                      : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  }`}
                >
                  {option}
                </button>
              </li>
            ))}
            {showCreateOption && (
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={false}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => selectOption(trimmed)}
                  className={`flex w-full items-center gap-1.5 border-t border-zinc-100 px-3.5 py-2 text-left text-sm font-medium text-amber-600 transition-colors dark:border-zinc-800 dark:text-amber-400 ${
                    filtered.length === highlightedIndex
                      ? "bg-amber-50 dark:bg-amber-950/40"
                      : "hover:bg-amber-50 dark:hover:bg-amber-950/30"
                  }`}
                >
                  {entityName === "procedure"
                    ? `Use “${trimmed}” (not on the price list)`
                    : `+ Add “${trimmed}” as a new ${entityName}`}
                </button>
              </li>
            )}
          </ul>
        )}
      </div>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">
        {options.length === 0
          ? `No ${entityName}s yet — type a name to add the first one.`
          : entityName === "procedure"
            ? allowCustom
              ? "Pick a procedure from the price list."
              : "Pick a procedure from the price list (typing a new name is turned off)."
            : `Type to search, or add a new ${entityName} if it isn't listed.`}
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
