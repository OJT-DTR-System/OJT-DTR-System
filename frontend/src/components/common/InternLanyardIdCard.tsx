import { useState, type CSSProperties } from "react";
import { RotateCw, UserRound } from "lucide-react";
import dswdLogo from "@/assets/dswd-bagong-buhay.png";
import loginBg from "@/assets/images/login-bg.jpg";
import { QrCodeDisplay } from "@/components/common/QrCodeDisplay";
import { cn } from "@/lib/utils";
import type { InternProfile } from "@/types/auth";
import {
  DEFAULT_ID_TEMPLATE_SETTINGS,
  type IdTemplateSettings,
  type TemplateFontFamily,
} from "@/types/idTemplate";
import type { IdCardData } from "@/types/qr";

const FONT_STACKS: Record<TemplateFontFamily, string> = {
  Inter: "'Inter Variable', Inter, ui-sans-serif, system-ui, sans-serif",
  Arial: "Arial, Helvetica, sans-serif",
  Georgia: "Georgia, Cambria, serif",
  Roboto: "Roboto, ui-sans-serif, system-ui, sans-serif",
  System: "ui-sans-serif, system-ui, -apple-system, sans-serif",
};

type LanyardTextScale = "compact" | "standard" | "large";

function resolveTextScale(namePt: number): LanyardTextScale {
  if (namePt <= 7.25) return "compact";
  if (namePt >= 9.0) return "large";
  return "standard";
}

function resolveLogoHeightPx(sizeMm: number): number {
  const clamped = Math.min(20, Math.max(6, Number.isFinite(sizeMm) ? sizeMm : 8));
  // Keep default 8mm at 48px (h-12) so the overlapping portrait spacing remains balanced.
  const px = clamped <= 8 ? 36 + (clamped - 6) * 6 : 48 + (clamped - 8) * 1.25;
  return Math.round(px);
}

const SCALE_CLASSES: Record<
  LanyardTextScale,
  {
    name: string;
    role: string;
    code: string;
    ribbon: string;
    school: string;
    notice: string;
  }
> = {
  compact: {
    name: "text-sm",
    role: "text-[11px]",
    code: "text-[10px]",
    ribbon: "text-[10px]",
    school: "text-[10px]",
    notice: "text-[10px]",
  },
  standard: {
    name: "text-base",
    role: "text-xs",
    code: "text-[11px]",
    ribbon: "text-[11px]",
    school: "text-[11px]",
    notice: "text-[10.5px]",
  },
  large: {
    name: "text-lg",
    role: "text-[13px]",
    code: "text-xs",
    ribbon: "text-xs",
    school: "text-xs",
    notice: "text-[11px]",
  },
};

interface InternLanyardIdCardProps {
  card: IdCardData;
  profile?: InternProfile | null;
  template?: IdTemplateSettings;
  customLogoUrl?: string | null;
  mode?: "flip" | "side-by-side";
  showLanyardStrap?: boolean;
  printable?: boolean;
  className?: string;
}

/* Shared fixed-layout DSWD lanyard intern ID card supporting click-to-flip and side-by-side print views */
export function InternLanyardIdCard({
  card,
  profile,
  template = DEFAULT_ID_TEMPLATE_SETTINGS,
  customLogoUrl = null,
  mode = "flip",
  showLanyardStrap = mode === "flip",
  printable = false,
  className,
}: InternLanyardIdCardProps) {
  const [isFlipped, setIsFlipped] = useState(false);

  const { colors, typography, logo } = template;
  const activeQr = card.qr_code?.is_active ? card.qr_code : null;
  const activeToken = activeQr ? activeQr.token : null;
  const photoUrl = card.photo_url ?? profile?.photo_url ?? null;
  const logoSrc =
    logo.source === "custom" && customLogoUrl ? customLogoUrl : dswdLogo;
  const logoHeightPx = resolveLogoHeightPx(logo.size_mm);
  const scale = SCALE_CLASSES[resolveTextScale(typography.name_pt)];
  const fontFamily = FONT_STACKS[typography.font_family] ?? FONT_STACKS.Inter;

  const cardSurfaceStyle: CSSProperties = {
    backgroundColor: colors.background,
    fontFamily,
  };

  const backdropOverlayStyle: CSSProperties = {
    background: `linear-gradient(135deg, color-mix(in srgb, ${colors.header_bg} 86%, #0f172a) 0%, color-mix(in srgb, ${colors.header_bg} 78%, transparent) 55%, color-mix(in srgb, ${colors.accent_primary} 68%, transparent) 100%)`,
  };

  const toggleFlip = () => setIsFlipped((prev) => !prev);

  /* Front face: tricolor rim, lanyard slot, agency logo, overlapping portrait, name, and intern code */
  const frontFace = (
    <article
      aria-label={`DSWD OJT ID Front for ${card.full_name}`}
      aria-hidden={mode === "flip" ? isFlipped : undefined}
      style={cardSurfaceStyle}
      className={cn(
        "lanyard-print-face flex flex-col overflow-hidden rounded-2xl border border-border shadow-[0_6px_20px_-4px_rgba(15,23,42,0.12),0_2px_6px_-1px_rgba(15,23,42,0.06)]",
        mode === "flip"
          ? "col-start-1 row-start-1 transition-shadow duration-200 group-hover:shadow-[0_10px_26px_-6px_rgba(15,23,42,0.16),0_4px_10px_-2px_rgba(15,23,42,0.08)] [backface-visibility:hidden]"
          : "w-[300px] shrink-0",
      )}
    >
      {/* Official DSWD tricolor top rim */}
      <div className="flex h-1.5 w-full shrink-0">
        <div className="flex-1" style={{ backgroundColor: colors.accent_primary }} />
        <div className="w-16" style={{ backgroundColor: colors.accent_secondary }} />
        <div className="w-8 bg-[#FCD116]" />
      </div>

      {/* Top header with lanyard punch slot and agency logo */}
      <div
        style={{ backgroundColor: colors.background }}
        className="px-4 pt-3 pb-[104px] text-center"
      >
        <div className="mb-2.5 flex justify-center">
          <span className="h-2 w-12 rounded-full bg-slate-200 ring-1 ring-slate-300/90 shadow-inner" />
        </div>
        <div className="flex min-h-[48px] items-center justify-center">
          {logo.visible && (
            <img
              src={logoSrc}
              alt="DSWD Logo"
              style={{ height: `${logoHeightPx}px` }}
              className="w-auto max-w-[220px] object-contain"
            />
          )}
        </div>
      </div>

      {/* Lower section with tinted backdrop, overlapping portrait, and intern identity */}
      <div
        style={{ backgroundColor: colors.header_bg }}
        className="relative flex flex-1 flex-col items-center px-5 pb-6 text-center text-white"
      >
        <img
          src={loginBg}
          alt=""
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 size-full object-cover"
        />
        <div
          aria-hidden="true"
          style={backdropOverlayStyle}
          className="pointer-events-none absolute inset-0"
        />

        <div className="relative z-10 -mt-[82px] flex size-[160px] items-center justify-center overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-50">
          {photoUrl ? (
            <img
              src={photoUrl}
              alt={`ID photo of ${card.full_name}`}
              className="size-full object-cover object-top"
            />
          ) : (
            <UserRound
              className="size-14 text-muted-foreground/60"
              aria-hidden="true"
            />
          )}
        </div>

        <div className="relative z-10 mt-4 w-full space-y-1">
          <p
            className={cn(
              "font-semibold leading-snug tracking-tight text-white",
              scale.name,
            )}
          >
            {card.full_name}
          </p>
          <p
            className={cn(
              "font-semibold uppercase tracking-[0.14em] text-blue-200",
              scale.role,
            )}
          >
            Intern
          </p>
        </div>
      </div>

      {/* Front footer with intern code on the right */}
      <div className="flex min-h-[33px] items-center justify-end border-t border-border bg-slate-50/90 px-4 py-2">
        {card.intern_code && (
          <span
            style={{ color: colors.text_primary }}
            className={cn("font-mono font-semibold tabular-nums", scale.code)}
          >
            {card.intern_code}
          </span>
        )}
      </div>
    </article>
  );

  /* Back face: tricolor rim, slot, QR pass ribbon, scannable QR, school, and agency notice */
  const backFace = (
    <article
      aria-label={`DSWD OJT ID Back for ${card.full_name}`}
      aria-hidden={mode === "flip" ? !isFlipped : undefined}
      style={cardSurfaceStyle}
      className={cn(
        "lanyard-print-face flex flex-col overflow-hidden rounded-2xl border border-border shadow-[0_6px_20px_-4px_rgba(15,23,42,0.12),0_2px_6px_-1px_rgba(15,23,42,0.06)]",
        mode === "flip"
          ? "col-start-1 row-start-1 [backface-visibility:hidden] [transform:rotateY(180deg)]"
          : "w-[300px] shrink-0",
      )}
    >
      {/* Matching top DSWD tricolor rim */}
      <div className="flex h-1.5 w-full shrink-0">
        <div className="flex-1" style={{ backgroundColor: colors.accent_primary }} />
        <div className="w-16" style={{ backgroundColor: colors.accent_secondary }} />
        <div className="w-8 bg-[#FCD116]" />
      </div>

      {/* Clean slot strip */}
      <div
        style={{ backgroundColor: colors.background }}
        className="px-4 pt-2.5 pb-2"
      >
        <div className="flex justify-center">
          <span className="h-2 w-12 rounded-full bg-slate-200 ring-1 ring-slate-300/90 shadow-inner" />
        </div>
      </div>

      {/* Full-width title ribbon */}
      <div
        style={{ backgroundColor: colors.header_bg }}
        className="flex items-center justify-center px-4 py-1.5 text-center text-white"
      >
        <p
          className={cn(
            "font-semibold uppercase tracking-[0.12em] text-white",
            scale.ribbon,
          )}
        >
          Attendance QR Pass
        </p>
      </div>

      {/* Scannable QR centerpiece, school, and official agency notice */}
      <div className="flex flex-1 flex-col items-center justify-between gap-2.5 px-4 py-3">
        <div className="flex flex-col items-center gap-2">
          <QrCodeDisplay
            value={activeToken}
            size={146}
            label={`Attendance QR code for ${card.full_name}`}
            emptyMessage="QR code revoked or not issued"
          />
        </div>

        <div className="w-full space-y-2">
          <div className="rounded-lg border border-border/80 bg-slate-50/80 px-3 py-1.5 text-center">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              School
            </p>
            <p
              style={{ color: colors.text_primary }}
              className={cn("mt-0.5 font-semibold leading-snug", scale.school)}
            >
              {card.school}
            </p>
          </div>

          <div
            className={cn(
              "rounded-lg border border-border/80 bg-slate-50/80 px-3 py-2 leading-snug text-muted-foreground",
              scale.notice,
            )}
          >
            <p style={{ color: colors.text_primary }} className="font-semibold">
              Property of DSWD
            </p>
            <p className="mt-0.5">
              Non-transferable and valid only for official DSWD OJT attendance
              logging. If found, return immediately to the DSWD OJT
              Administrator.
            </p>
          </div>
        </div>
      </div>

      {/* Back footer */}
      <div className="flex min-h-[33px] items-center justify-between border-t border-border bg-slate-50/90 px-4 py-2 text-[11px]">
        <span className="font-medium text-muted-foreground">
          Present QR at DSWD kiosk
        </span>
        {mode === "flip" ? (
          <span
            style={{ color: colors.accent_primary }}
            className="inline-flex items-center gap-1 font-medium transition-opacity group-hover:opacity-80"
          >
            <RotateCw className="size-3" />
            Show ID
          </span>
        ) : (
          card.intern_code && (
            <span
              style={{ color: colors.text_primary }}
              className="font-mono text-[10.5px] font-semibold tabular-nums"
            >
              {card.intern_code}
            </span>
          )
        )}
      </div>
    </article>
  );

  /* Side-by-side mode for admin editor preview, intern ID card page, and crisp front+back printing */
  if (mode === "side-by-side") {
    return (
      <div
        id={printable ? "printable-id-card" : undefined}
        aria-label={`DSWD OJT ID Card for ${card.full_name}`}
        className={cn(
          "id-card-side-by-side flex flex-col items-center justify-center gap-6 select-none sm:flex-row sm:items-stretch",
          className,
        )}
      >
        <div className="flex flex-col items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-current opacity-65 print:hidden">
            Front
          </span>
          <div className="flex flex-1">{frontFace}</div>
        </div>

        <div className="flex flex-col items-center gap-2">
          <span className="text-[11px] font-medium uppercase tracking-wider text-current opacity-65 print:hidden">
            Back
          </span>
          <div className="flex flex-1">{backFace}</div>
        </div>
      </div>
    );
  }

  /* Interactive click-to-flip mode with lanyard strap for Intern Profile */
  return (
    <div
      className={cn(
        "flex w-full max-w-[340px] flex-col items-center select-none",
        showLanyardStrap && "-mt-6 sm:-mt-7",
        className,
      )}
    >
      {/* Stationary split DSWD lanyard straps anchored flush to page header */}
      {showLanyardStrap && (
        <div
          aria-hidden="true"
          className="relative z-10 flex flex-col items-center -mb-5 pointer-events-none"
        >
          <svg
            width="132"
            height="106"
            viewBox="0 0 132 106"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className="drop-shadow-[0_2px_4px_rgba(15,23,42,0.16)]"
          >
            {/* Right lanyard strap (behind overlap) */}
            <path d="M84 0H106L77 74H57L84 0Z" fill={colors.header_bg} />
            <path
              d="M88.5 0H101.5L72.5 74H61.5L88.5 0Z"
              fill={colors.accent_primary}
              fillOpacity="0.45"
            />
            <path d="M103 0H106L77 74H74L103 0Z" fill="#FCD116" />

            {/* Subtle shadow where left strap overlaps right strap near crimp */}
            <path d="M60 58L77 74H57L60 58Z" fill="#0F172A" fillOpacity="0.22" />

            {/* Left lanyard strap */}
            <path d="M26 0H48L75 74H55L26 0Z" fill={colors.header_bg} />
            <path
              d="M30.5 0H43.5L70.5 74H59.5L30.5 0Z"
              fill={colors.accent_primary}
              fillOpacity="0.45"
            />
            <path d="M26 0H29L58 74H55L26 0Z" fill={colors.accent_secondary} />

            {/* Metal crimp collar joining both straps */}
            <rect
              x="52"
              y="69"
              width="28"
              height="10"
              rx="3"
              fill="#CBD5E1"
              stroke="#94A3B8"
              strokeWidth="1"
            />
            <circle cx="66" cy="74" r="2" fill="#64748B" />

            {/* Swivel hook ring and badge strap tab seated into card slot */}
            <path
              d="M60 79V86C60 89.3137 62.6863 92 66 92C69.3137 92 72 89.3137 72 86V79"
              stroke="#94A3B8"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
            <rect
              x="61"
              y="87"
              width="10"
              height="17"
              rx="2.5"
              fill="#E2E8F0"
              stroke="#94A3B8"
              strokeWidth="1"
            />
          </svg>
        </div>
      )}

      {/* 3D click-to-flip ID badge (Front: Photo & Identity, Back: Attendance QR Pass) */}
      <div
        onClick={toggleFlip}
        className="group relative w-full cursor-pointer text-left rounded-2xl [perspective:1200px]"
      >
        <div
          className={cn(
            "id-card-flipper relative grid w-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none [transform-style:preserve-3d]",
            isFlipped && "[transform:rotateY(180deg)]",
          )}
        >
          {frontFace}
          {backFace}
        </div>
      </div>

      {/* Explicit accessible flip control */}
      <button
        type="button"
        onClick={toggleFlip}
        aria-pressed={isFlipped}
        aria-label={
          isFlipped
            ? `Show front ID photo for ${card.full_name}`
            : `Show back QR code for ${card.full_name}`
        }
        className="mt-3 inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-2 text-xs font-medium text-foreground shadow-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <RotateCw
          className="size-3.5 text-muted-foreground"
          aria-hidden="true"
        />
        {isFlipped ? "Flip to ID Front" : "Flip to QR Code"}
      </button>
    </div>
  );
}
