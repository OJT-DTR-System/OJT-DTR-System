const FOCUSABLE_SELECTOR =
  'input:not([disabled]):not(.sr-only), select:not([disabled]), textarea:not([disabled]), button:not([disabled]), [tabindex]:not([tabindex="-1"])';

/* Re-trigger horizontal shake animation on invalid fields inside a submitted form */
export function shakeInvalidFields(
  container: ParentNode | null,
  options?: { focusFirst?: boolean },
): void {
  if (!container) return;

  requestAnimationFrame(() => {
    const invalidNodes = container.querySelectorAll<HTMLElement>(
      '[aria-invalid="true"]',
    );
    if (invalidNodes.length === 0) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (!prefersReducedMotion) {
      const targets = new Set<HTMLElement>();
      for (const node of invalidNodes) {
        const group = node.closest<HTMLElement>("[data-shake-group]");
        targets.add(group ?? node);
      }

      for (const target of targets) {
        target.classList.remove("animate-field-shake");
        // Force reflow so repeated submit attempts replay the CSS keyframe
        void target.offsetWidth;
        target.classList.add("animate-field-shake");

        const handleAnimationEnd = (event: AnimationEvent) => {
          if (event.target !== target || event.animationName !== "field-shake") {
            return;
          }
          target.classList.remove("animate-field-shake");
          target.removeEventListener("animationend", handleAnimationEnd);
        };
        target.addEventListener("animationend", handleAnimationEnd);
      }
    }

    if (options?.focusFirst) {
      for (const node of invalidNodes) {
        if (node.matches(FOCUSABLE_SELECTOR)) {
          node.focus();
          break;
        }
        const group = node.closest<HTMLElement>("[data-shake-group]");
        const fallback = (group ?? node).querySelector<HTMLElement>(
          FOCUSABLE_SELECTOR,
        );
        if (fallback) {
          fallback.focus();
          break;
        }
      }
    }
  });
}
