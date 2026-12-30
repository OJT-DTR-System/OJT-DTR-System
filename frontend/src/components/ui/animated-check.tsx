import { cn } from "@/lib/utils";

type AnimatedCheckProps = {
  size?: "xs" | "sm" | "md" | "lg";
  pulse?: boolean;
  className?: string;
};

const SIZE_STYLES = {
  xs: { box: "size-6", icon: "size-3.5", stroke: 3, shadow: "" },
  sm: { box: "size-10", icon: "size-5", stroke: 2.75, shadow: "shadow-sm shadow-emerald-600/20" },
  md: { box: "size-14", icon: "size-7", stroke: 2.75, shadow: "shadow-md shadow-emerald-600/25" },
  lg: { box: "size-16", icon: "size-8", stroke: 2.75, shadow: "shadow-md shadow-emerald-600/25" },
} as const;

/* Self-drawing emerald checkmark badge using GPU keyframes from index.css */
export function AnimatedCheck({
  size = "md",
  pulse,
  className,
}: AnimatedCheckProps) {
  const { box, icon, stroke, shadow } = SIZE_STYLES[size];
  const showPulse = pulse ?? size !== "xs";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center",
        box,
        className,
      )}
    >
      {showPulse && (
        <span className="animate-scan-ring-pulse absolute inset-0 rounded-full bg-emerald-500/25" />
      )}
      <span
        className={cn(
          "animate-scan-badge-pop relative flex size-full items-center justify-center rounded-full bg-emerald-500 text-white",
          shadow,
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          className={icon}
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M5 13l4 4L19 7" className="animate-scan-check-draw" />
        </svg>
      </span>
    </span>
  );
}
