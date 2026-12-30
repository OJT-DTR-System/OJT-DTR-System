import { Check, ChevronDown, X } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";

const OTHER_SENTINEL = "__OTHER__";

export type SearchableSelectOption =
  | string
  | {
      value: string;
      label?: string;
      description?: string;
    };

type NormalizedOption = {
  value: string;
  label: string;
  description?: string;
};

type SearchableSelectProps = {
  id: string;
  options: readonly SearchableSelectOption[];
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  otherPlaceholder?: string;
  allowOther?: boolean;
  invalid?: boolean;
  required?: boolean;
  describedBy?: string;
  inputClassName?: string;
};

function normalizeOption(option: SearchableSelectOption): NormalizedOption {
  if (typeof option === "string") {
    return { value: option, label: option };
  }
  return {
    value: option.value,
    label: option.label ?? option.value,
    description: option.description,
  };
}

export function SearchableSelect({
  id,
  options,
  value,
  onChange,
  onBlur,
  placeholder = "Search or select...",
  otherPlaceholder = "Specify custom value",
  allowOther = true,
  invalid = false,
  required = false,
  describedBy,
  inputClassName = "",
}: SearchableSelectProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const customInputRef = useRef<HTMLInputElement>(null);

  const normalizedOptions = useMemo(
    () => options.map(normalizeOption),
    [options],
  );

  const optionValueSet = useMemo(
    () => new Set(normalizedOptions.map((opt) => opt.value)),
    [normalizedOptions],
  );

  const isPresetValue = value !== "" && optionValueSet.has(value);
  const [isOtherMode, setIsOtherMode] = useState(
    () => value !== "" && !optionValueSet.has(value),
  );
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState(isPresetValue ? value : "");
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  // Sync search input text when external value changes (e.g. form reset or preset selection)
  useEffect(() => {
    if (!isOtherMode && !isOpen) {
      setQuery(optionValueSet.has(value) ? value : "");
    }
  }, [value, optionValueSet, isOtherMode, isOpen]);

  // Close dropdown and revert unsaved search text when clicking outside
  useEffect(() => {
    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
        if (!isOtherMode) {
          setQuery(optionValueSet.has(value) ? value : "");
        }
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOtherMode, optionValueSet, value]);

  // Filter preset options by case-insensitive substring match on label or description
  const filteredOptions = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed || (value && trimmed === value.toLowerCase())) {
      return normalizedOptions;
    }
    return normalizedOptions.filter(
      (opt) =>
        opt.label.toLowerCase().includes(trimmed) ||
        (opt.description?.toLowerCase().includes(trimmed) ?? false),
    );
  }, [normalizedOptions, query, value]);

  const navigableItems = useMemo(
    () =>
      allowOther
        ? [...filteredOptions.map((opt) => opt.value), OTHER_SENTINEL]
        : filteredOptions.map((opt) => opt.value),
    [filteredOptions, allowOther],
  );

  // Select a preset option or switch into custom "Other" input mode
  const selectItem = (item: string) => {
    if (item === OTHER_SENTINEL) {
      setIsOtherMode(true);
      setIsOpen(false);
      const seeded =
        query.trim() && !optionValueSet.has(query.trim()) ? query.trim() : "";
      onChange(seeded);
      requestAnimationFrame(() => customInputRef.current?.focus());
      return;
    }

    setIsOtherMode(false);
    setQuery(item);
    setIsOpen(false);
    onChange(item);
    onBlur?.();
  };

  // Clear selection and return to preset search mode
  const handleClear = () => {
    setIsOtherMode(false);
    setQuery("");
    setIsOpen(false);
    onChange("");
    onBlur?.();
  };

  // Handle keyboard navigation inside the combobox input
  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(0);
      } else {
        setHighlightedIndex((prev) =>
          navigableItems.length > 0 ? (prev + 1) % navigableItems.length : 0,
        );
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(Math.max(navigableItems.length - 1, 0));
      } else {
        setHighlightedIndex((prev) =>
          navigableItems.length > 0
            ? (prev - 1 + navigableItems.length) % navigableItems.length
            : 0,
        );
      }
      return;
    }

    if (event.key === "Enter" && isOpen) {
      event.preventDefault();
      const item = navigableItems[highlightedIndex];
      if (item) {
        selectItem(item);
      }
      return;
    }

    if (event.key === "Escape") {
      setIsOpen(false);
      setQuery(optionValueSet.has(value) ? value : "");
    }
  };

  // Render custom text input when "Other" mode is active
  if (isOtherMode) {
    return (
      <div className="space-y-1.5">
        <div data-shake-group="" className="relative">
          <input
            ref={customInputRef}
            id={id}
            type="text"
            value={value}
            placeholder={otherPlaceholder}
            aria-invalid={invalid}
            aria-required={required || undefined}
            aria-describedby={describedBy}
            onChange={(e) => onChange(e.target.value)}
            onBlur={onBlur}
            className={`${inputClassName} pr-24`}
          />
          <button
            type="button"
            onClick={() => {
              setIsOtherMode(false);
              setQuery("");
              onChange("");
              setIsOpen(true);
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded px-1.5 py-0.5 text-[11px] font-medium text-primary hover:bg-primary/10 focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            From list
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <div data-shake-group="" className="relative">
        <input
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-invalid={invalid}
          aria-required={required || undefined}
          aria-describedby={describedBy}
          autoComplete="off"
          placeholder={placeholder}
          value={query}
          onFocus={() => {
            setIsOpen(true);
            setHighlightedIndex(0);
          }}
          onChange={(e) => {
            const nextQuery = e.target.value;
            setQuery(nextQuery);
            setIsOpen(true);
            setHighlightedIndex(0);
            // Clear committed value if user edits text away from the selected option
            if (value && nextQuery !== value) {
              onChange("");
            }
          }}
          onBlur={() => {
            // Defer blur cleanup so option clicks register before closing
            requestAnimationFrame(() => {
              if (!containerRef.current?.contains(document.activeElement)) {
                setIsOpen(false);
                setQuery(optionValueSet.has(value) ? value : "");
                onBlur?.();
              }
            });
          }}
          onKeyDown={handleKeyDown}
          className={`${inputClassName} pr-14`}
        />

        <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
          {value && (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Clear selection"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleClear}
              className="flex size-6 cursor-pointer items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="size-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            aria-label="Toggle options"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              setIsOpen((prev) => !prev);
              setHighlightedIndex(0);
            }}
            className="flex size-6 cursor-pointer items-center justify-center rounded text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
          >
            <ChevronDown
              className={`size-3.5 transition-transform duration-150 ${
                isOpen ? "rotate-180" : ""
              }`}
            />
          </button>
        </div>
      </div>

      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute z-50 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 text-sm shadow-lg ring-1 ring-slate-900/5"
        >
          {filteredOptions.length === 0 ? (
            <li className="px-3 py-2 text-xs text-slate-500">
              No matching options found.
            </li>
          ) : (
            filteredOptions.map((option, index) => {
              const isSelected = option.value === value;
              const isHighlighted = index === highlightedIndex;
              return (
                <li
                  key={option.value}
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    selectItem(option.value);
                  }}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                    isHighlighted
                      ? "bg-primary/10 text-primary"
                      : "text-foreground hover:bg-slate-50"
                  } ${isSelected ? "font-semibold" : "font-normal"}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate">{option.label}</span>
                    {option.description && (
                      <span className="block truncate text-[11px] font-normal text-slate-500">
                        {option.description}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Check className="size-3.5 shrink-0 text-primary" />
                  )}
                </li>
              );
            })
          )}

          {allowOther && (
            <li
              role="option"
              aria-selected={false}
              onMouseDown={(e) => {
                e.preventDefault();
                selectItem(OTHER_SENTINEL);
              }}
              onMouseEnter={() => setHighlightedIndex(filteredOptions.length)}
              className={`mt-1 cursor-pointer border-t border-slate-100 px-3 py-2 text-xs font-medium transition-colors ${
                highlightedIndex === filteredOptions.length
                  ? "bg-primary/10 text-primary"
                  : "text-primary hover:bg-slate-50"
              }`}
            >
              Other (specify)
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
