import { Check, ChevronDown } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";

export type PhoneCountry = {
  code: string;
  name: string;
  dialCode: string;
  groups: readonly number[];
  placeholder: string;
  stripLeadingZero?: boolean;
};

export const PHONE_COUNTRIES: readonly PhoneCountry[] = [
  {
    code: "PH",
    name: "Philippines",
    dialCode: "+63",
    groups: [3, 3, 4],
    placeholder: "917-123-4567",
    stripLeadingZero: true,
  },
  {
    code: "US",
    name: "United States / Canada",
    dialCode: "+1",
    groups: [3, 3, 4],
    placeholder: "201-555-0123",
  },
  {
    code: "SG",
    name: "Singapore",
    dialCode: "+65",
    groups: [4, 4],
    placeholder: "8123-4567",
  },
  {
    code: "JP",
    name: "Japan",
    dialCode: "+81",
    groups: [2, 4, 4],
    placeholder: "90-1234-5678",
    stripLeadingZero: true,
  },
  {
    code: "KR",
    name: "South Korea",
    dialCode: "+82",
    groups: [2, 4, 4],
    placeholder: "10-1234-5678",
    stripLeadingZero: true,
  },
  {
    code: "MY",
    name: "Malaysia",
    dialCode: "+60",
    groups: [2, 4, 4],
    placeholder: "12-3456-7890",
    stripLeadingZero: true,
  },
  {
    code: "AU",
    name: "Australia",
    dialCode: "+61",
    groups: [3, 3, 3],
    placeholder: "412-345-678",
    stripLeadingZero: true,
  },
  {
    code: "GB",
    name: "United Kingdom",
    dialCode: "+44",
    groups: [4, 6],
    placeholder: "7400-123456",
    stripLeadingZero: true,
  },
  {
    code: "AE",
    name: "United Arab Emirates",
    dialCode: "+971",
    groups: [2, 3, 4],
    placeholder: "50-123-4567",
    stripLeadingZero: true,
  },
  {
    code: "HK",
    name: "Hong Kong",
    dialCode: "+852",
    groups: [4, 4],
    placeholder: "5123-4567",
  },
  {
    code: "TW",
    name: "Taiwan",
    dialCode: "+886",
    groups: [3, 3, 3],
    placeholder: "912-345-678",
    stripLeadingZero: true,
  },
  {
    code: "SA",
    name: "Saudi Arabia",
    dialCode: "+966",
    groups: [2, 3, 4],
    placeholder: "50-123-4567",
    stripLeadingZero: true,
  },
];

const DEFAULT_COUNTRY = PHONE_COUNTRIES[0];

// Sort longest dial codes first so prefix matching picks +852 before +8, etc.
const COUNTRIES_BY_DIAL_LENGTH = [...PHONE_COUNTRIES].sort(
  (a, b) => b.dialCode.length - a.dialCode.length,
);

// Split raw local digits into hyphen-separated groups capped at the country's digit length
export function formatLocalPhoneDigits(
  rawDigits: string,
  groups: readonly number[],
): string {
  const maxDigits = groups.reduce((sum, len) => sum + len, 0);
  const digits = rawDigits.replace(/\D/g, "").slice(0, maxDigits);
  const parts: string[] = [];
  let cursor = 0;

  for (const size of groups) {
    if (cursor >= digits.length) break;
    parts.push(digits.slice(cursor, cursor + size));
    cursor += size;
  }

  return parts.join("-");
}

// Parse an existing combined value (e.g. "+63 917-123-4567") into country + local digits
function parsePhoneValue(value: string): {
  country: PhoneCountry | null;
  localDigits: string;
} {
  const trimmed = value.trim();
  if (!trimmed) {
    return { country: null, localDigits: "" };
  }

  const matched = COUNTRIES_BY_DIAL_LENGTH.find((country) =>
    trimmed.startsWith(country.dialCode),
  );
  if (matched) {
    const rest = trimmed.slice(matched.dialCode.length).replace(/\D/g, "");
    return { country: matched, localDigits: rest };
  }

  return { country: null, localDigits: trimmed.replace(/\D/g, "") };
}

type PhoneInputProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  onBlur?: () => void;
  invalid?: boolean;
  describedBy?: string;
};

export function PhoneInput({
  id,
  value,
  onChange,
  onBlur,
  invalid = false,
  describedBy,
}: PhoneInputProps) {
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const parsed = parsePhoneValue(value);
  const [selectedCountry, setSelectedCountry] = useState<PhoneCountry>(
    () => parsed.country ?? DEFAULT_COUNTRY,
  );
  const [isOpen, setIsOpen] = useState(false);

  const activeCountry = parsed.country ?? selectedCountry;
  const formattedLocal = formatLocalPhoneDigits(
    parsed.localDigits,
    activeCountry.groups,
  );

  // Close country dropdown when clicking outside the composite input
  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [isOpen]);

  // Normalize pasted/typed digits for the active country and emit combined value
  const handleNumberChange = (rawInput: string) => {
    let digits = rawInput.replace(/\D/g, "");
    const dialDigits = activeCountry.dialCode.slice(1);
    const maxDigits = activeCountry.groups.reduce((sum, len) => sum + len, 0);

    // Handle full international paste (e.g. "639171234567") when dial code is duplicated
    if (digits.startsWith(dialDigits) && digits.length > maxDigits) {
      digits = digits.slice(dialDigits.length);
    }

    // Strip leading trunk 0 for countries like PH (0917... -> 917...)
    if (activeCountry.stripLeadingZero && digits.startsWith("0")) {
      digits = digits.replace(/^0+/, "");
    }

    const formatted = formatLocalPhoneDigits(digits, activeCountry.groups);
    onChange(formatted ? `${activeCountry.dialCode} ${formatted}` : "");
  };

  // Switch country code and re-group any already-entered local digits
  const handleSelectCountry = (country: PhoneCountry) => {
    setSelectedCountry(country);
    setIsOpen(false);

    if (parsed.localDigits) {
      const reformatted = formatLocalPhoneDigits(
        parsed.localDigits,
        country.groups,
      );
      onChange(reformatted ? `${country.dialCode} ${reformatted}` : "");
    }

    inputRef.current?.focus();
  };

  return (
    <div ref={containerRef} className="relative">
      <div
        data-shake-group=""
        className={`flex h-10 w-full items-center rounded-lg border bg-card text-sm text-foreground transition-colors ${
          invalid
            ? "border-destructive bg-destructive/5 focus-within:border-destructive focus-within:ring-3 focus-within:ring-destructive/15"
            : "border-input hover:border-slate-400 focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15"
        }`}
      >
        {/* Country dial code selector trigger */}
        <button
          type="button"
          aria-label="Country code"
          aria-haspopup="listbox"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          onClick={() => setIsOpen((prev) => !prev)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setIsOpen(false);
          }}
          className="flex h-full shrink-0 cursor-pointer items-center gap-1 rounded-l-lg border-r border-slate-200 bg-slate-50/70 px-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/30"
        >
          <span className="font-semibold tracking-tight text-slate-500">
            {activeCountry.code}
          </span>
          <span className="tabular-nums text-foreground">
            {activeCountry.dialCode}
          </span>
          <ChevronDown
            className={`size-3.5 text-slate-500 transition-transform ${
              isOpen ? "rotate-180" : ""
            }`}
            aria-hidden="true"
          />
        </button>

        {/* Hyphen-formatted local phone number input */}
        <input
          ref={inputRef}
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          value={formattedLocal}
          onChange={(e) => handleNumberChange(e.target.value)}
          onBlur={onBlur}
          placeholder={activeCountry.placeholder}
          aria-invalid={invalid}
          aria-describedby={describedBy}
          className="h-full w-full min-w-0 rounded-r-lg bg-transparent px-2.5 text-sm tabular-nums text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
      </div>

      {/* Country options dropdown */}
      {isOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Country codes"
          className="absolute left-0 z-30 mt-1 max-h-56 w-64 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg shadow-slate-900/10"
        >
          {PHONE_COUNTRIES.map((country) => {
            const isSelected = country.code === activeCountry.code;
            return (
              <li
                key={country.code}
                role="option"
                aria-selected={isSelected}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => handleSelectCountry(country)}
                className={`flex cursor-pointer items-center justify-between gap-2 px-3 py-1.5 text-xs transition-colors ${
                  isSelected
                    ? "bg-primary/10 font-medium text-primary"
                    : "text-foreground hover:bg-slate-100"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="w-6 shrink-0 font-semibold text-slate-500">
                    {country.code}
                  </span>
                  <span className="truncate">{country.name}</span>
                </span>
                <span className="flex shrink-0 items-center gap-1.5 tabular-nums text-slate-600">
                  <span>{country.dialCode}</span>
                  {isSelected && (
                    <Check
                      className="size-3.5 text-primary"
                      aria-hidden="true"
                    />
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
