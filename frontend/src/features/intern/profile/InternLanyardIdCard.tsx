import { useState } from "react";
import { RotateCw, UserRound } from "lucide-react";
import dswdLogo from "@/assets/dswd-bagong-buhay.png";
import loginBg from "@/assets/images/login-bg.jpg";
import { QrCodeDisplay } from "@/components/common/QrCodeDisplay";
import { cn } from "@/lib/utils";
import type { InternProfile } from "@/types/auth";
import type { IdCardData } from "@/types/qr";

interface InternLanyardIdCardProps {
  card: IdCardData;
  profile?: InternProfile | null;
  className?: string;
}

/* Stationary lanyard strap, metal swivel clasp, and click-to-flip DSWD intern ID card */
export function InternLanyardIdCard({
  card,
  profile,
  className,
}: InternLanyardIdCardProps) {
  const [isFlipped, setIsFlipped] = useState(false);

  const activeQr = card.qr_code?.is_active ? card.qr_code : null;
  const activeToken = activeQr ? activeQr.token : null;
  const photoUrl = card.photo_url ?? profile?.photo_url ?? null;
  const toggleFlip = () => setIsFlipped((prev) => !prev);

  return (
    <div
      className={cn(
        "flex w-full max-w-[340px] flex-col items-center select-none -mt-6 sm:-mt-7",
        className,
      )}
    >
      {/* Stationary split DSWD lanyard straps anchored flush to page header */}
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
          <path d="M84 0H106L77 74H57L84 0Z" fill="var(--dswd-navy)" />
          <path
            d="M88.5 0H101.5L72.5 74H61.5L88.5 0Z"
            fill="var(--dswd-primary)"
            fillOpacity="0.45"
          />
          <path d="M103 0H106L77 74H74L103 0Z" fill="var(--dswd-yellow)" />

          {/* Subtle shadow where left strap overlaps right strap near crimp */}
          <path d="M60 58L77 74H57L60 58Z" fill="#0F172A" fillOpacity="0.22" />

          {/* Left lanyard strap */}
          <path d="M26 0H48L75 74H55L26 0Z" fill="var(--d swd-navy)" />
          <path
            d="M30.5 0H43.5L70.5 74H59.5L30.5 0Z"
            fill="var(--dswd-primary)"
            fillOpacity="0.45"
          />
          <path d="M26 0H29L58 74H55L26 0Z" fill="var(--dswd-red)" />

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
          {/* FRONT FACE — Intern ID photo and primary identity */}
          <article
            aria-hidden={isFlipped}
            className="col-start-1 row-start-1 flex flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-[0_6px_20px_-4px_rgba(15,23,42,0.12),0_2px_6px_-1px_rgba(15,23,42,0.06)] transition-shadow duration-200 group-hover:shadow-[0_10px_26px_-6px_rgba(15,23,42,0.16),0_4px_10px_-2px_rgba(15,23,42,0.08)] [backface-visibility:hidden]"
          >
            {/* Official DSWD tricolor top rim (matches back face) */}
            <div className="flex h-1.5 w-full">
              <div className="flex-1 bg-[var(--dswd-primary)]" />
              <div className="w-16 bg-[var(--dswd-red)]" />
              <div className="w-8 bg-[var(--dswd-yellow)]" />
            </div>

            {/* Clean white top header with lanyard slot and DSWD Bagong Buhay logo */}
            <div className="bg-white px-4 pt-3 pb-[108px] text-center">
              <div className="mb-2.5 flex justify-center">
                <span className="h-2 w-12 rounded-full bg-slate-200 ring-1 ring-slate-300/90 shadow-inner" />
              </div>
              <div className="flex justify-center">
                <img
                  src={dswdLogo}
                  alt="DSWD Logo"
                  className="h-12 w-auto object-contain"
                />
              </div>
            </div>

            {/* Lower section with bluish login-bg backdrop, overlapping portrait, and identity */}
            <div className="relative flex flex-1 flex-col items-center bg-[#172554] px-5 pb-6 text-center text-white">
              <img
                src={loginBg}
                alt=""
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 size-full object-cover"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0f172a]/85 via-[#172554]/78 to-[#003DA5]/68"
              />

              <div className="relative z-10 -mt-[82px] flex size-[164px] items-center justify-center overflow-hidden rounded-xl border-2 border-slate-300 bg-slate-50">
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
                <p className="text-base font-semibold leading-snug tracking-tight text-white">
                  {card.full_name}
                </p>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-200">
                  Intern
                </p>
              </div>
            </div>

            {/* Front footer with intern ID on the right */}
            <div className="flex items-center justify-end border-t border-border bg-slate-50/80 px-4 py-2 text-[11px]">
              {card.intern_code && (
                <span className="font-mono text-[11px] font-semibold tabular-nums text-foreground">
                  {card.intern_code}
                </span>
              )}
            </div>
          </article>

          {/* BACK FACE — Scannable Attendance QR code and official agency notice */}
          <article
            aria-hidden={!isFlipped}
            className="col-start-1 row-start-1 flex flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-[0_6px_20px_-4px_rgba(15,23,42,0.12),0_2px_6px_-1px_rgba(15,23,42,0.06)] [backface-visibility:hidden] [transform:rotateY(180deg)]"
          >
            {/* Matching top DSWD tricolor rim */}
            <div className="flex h-1.5 w-full">
              <div className="flex-1 bg-[var(--dswd-primary)]" />
              <div className="w-16 bg-[var(--dswd-red)]" />
              <div className="w-8 bg-[var(--dswd-yellow)]" />
            </div>

            {/* Clean white slot strip */}
            <div className="bg-white px-4 pt-2.5 pb-2">
              <div className="flex justify-center">
                <span className="h-2 w-12 rounded-full bg-slate-200 ring-1 ring-slate-300/90 shadow-inner" />
              </div>
            </div>

            {/* Matching full-width navy title ribbon */}
            <div className="flex items-center justify-center bg-[var(--dswd-navy)] px-4 py-1.5 text-center text-white">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white">
                Attendance QR Pass
              </p>
            </div>

            {/* Scannable QR centerpiece, school, and agency notice */}
            <div className="flex flex-1 flex-col items-center justify-between gap-2.5 px-4 py-3">
              <div className="flex flex-col items-center gap-2">
                <QrCodeDisplay
                  value={activeToken}
                  size={146}
                  label={`Attendance QR code for ${card.full_name}`}
                  emptyMessage="QR code revoked or not issued"
                />
              </div>

              {/* School & official agency notice */}
              <div className="w-full space-y-2">
                <div className="rounded-lg border border-border/80 bg-slate-50/70 px-3 py-1.5 text-center">
                  <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    School
                  </p>
                  <p className="mt-0.5 text-[11px] font-semibold leading-snug text-foreground">
                    {card.school}
                  </p>
                </div>

                <div className="rounded-lg border border-border/80 bg-slate-50/70 px-3 py-2 text-[10.5px] leading-snug text-muted-foreground">
                  <p className="font-semibold text-foreground">
                    Property of DSWD
                  </p>
                  <p className="mt-0.5">
                    Non-transferable and valid only for official DSWD OJT
                    attendance logging. If found, return immediately to the DSWD
                    OJT Administrator.
                  </p>
                </div>
              </div>
            </div>

            {/* Back footer */}
            <div className="flex items-center justify-between border-t border-border bg-slate-50/80 px-4 py-2 text-[11px]">
              <span className="font-medium text-muted-foreground">
                Present QR at DSWD kiosk
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-primary transition-colors group-hover:text-[var(--dswd-navy)]">
                <RotateCw className="size-3" />
                Show ID
              </span>
            </div>
          </article>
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
