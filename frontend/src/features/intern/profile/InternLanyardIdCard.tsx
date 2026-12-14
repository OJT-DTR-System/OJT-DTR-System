import { useState } from "react";
import { RotateCw, ShieldCheck, ShieldAlert } from "lucide-react";
import dswdLogo from "@/assets/dswd-ojt-dtr-horizontal-logo.svg";
import { QrCodeDisplay } from "@/components/common/QrCodeDisplay";
import { formatManilaDate, formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";
import type { InternProfile } from "@/types/auth";
import type { IdCardData } from "@/types/qr";

interface InternLanyardIdCardProps {
  card: IdCardData;
  profile?: InternProfile | null;
  email?: string | null;
  className?: string;
}

/* Stationary lanyard strap, metal swivel clasp, and click-to-flip DSWD intern ID card */
export function InternLanyardIdCard({
  card,
  profile,
  email,
  className,
}: InternLanyardIdCardProps) {
  const [isFlipped, setIsFlipped] = useState(false);

  const activeQr = card.qr_code?.is_active ? card.qr_code : null;
  const activeToken = activeQr ? activeQr.token : null;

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
          <path
            d="M103 0H106L77 74H74L103 0Z"
            fill="var(--dswd-yellow)"
          />

          {/* Subtle shadow where left strap overlaps right strap near crimp */}
          <path d="M60 58L77 74H57L60 58Z" fill="#0F172A" fillOpacity="0.22" />

          {/* Left lanyard strap */}
          <path d="M26 0H48L75 74H55L26 0Z" fill="var(--dswd-navy)" />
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

      {/* 3D click-to-flip ID badge */}
      <button
        type="button"
        onClick={() => setIsFlipped((prev) => !prev)}
        aria-pressed={isFlipped}
        aria-label={
          isFlipped
            ? `DSWD OJT ID Card back for ${card.full_name}. Click to flip to front QR code.`
            : `DSWD OJT ID Card front for ${card.full_name}. Click to flip to back details.`
        }
        className="group relative w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 rounded-2xl [perspective:1200px]"
      >
        <div
          className={cn(
            "id-card-flipper relative grid w-full transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] [transform-style:preserve-3d]",
            isFlipped && "[transform:rotateY(180deg)]",
          )}
        >
          {/* FRONT FACE — Scannable QR and primary identity */}
          <article
            aria-hidden={isFlipped}
            className="col-start-1 row-start-1 flex flex-col overflow-hidden rounded-2xl border border-border bg-white shadow-[0_6px_20px_-4px_rgba(15,23,42,0.12),0_2px_6px_-1px_rgba(15,23,42,0.06)] transition-shadow duration-200 group-hover:shadow-[0_10px_26px_-6px_rgba(15,23,42,0.16),0_4px_10px_-2px_rgba(15,23,42,0.08)] [backface-visibility:hidden]"
          >
            {/* DSWD agency header with recessed lanyard slot */}
            <div className="bg-[var(--dswd-navy)] px-4 pt-2.5 pb-3.5 text-center text-white">
              <div className="mb-2.5 flex justify-center">
                <span className="h-2 w-12 rounded-full bg-slate-950/45 ring-1 ring-white/20 shadow-inner" />
              </div>
              <div className="flex flex-col items-center gap-2">
                <div className="flex h-10 items-center justify-center rounded-md bg-white px-2.5 py-1.5 shadow-xs">
                  <img
                    src={dswdLogo}
                    alt="DSWD Logo"
                    className="h-full w-auto object-contain"
                  />
                </div>
                <p className="text-xs font-semibold tracking-wide text-blue-50">
                  DSWD OJT Intern ID
                </p>
              </div>
            </div>

            {/* Official DSWD tricolor accent bar */}
            <div className="flex h-1 w-full">
              <div className="flex-1 bg-[var(--dswd-primary)]" />
              <div className="w-14 bg-[var(--dswd-red)]" />
              <div className="w-7 bg-[var(--dswd-yellow)]" />
            </div>

            {/* Scannable QR and intern identity */}
            <div className="flex flex-1 flex-col items-center px-5 py-3.5 text-center">
              <QrCodeDisplay
                value={activeToken}
                size={146}
                label={`Attendance QR code for ${card.full_name}`}
                emptyMessage="QR code revoked or not issued"
              />

              <div className="mt-2.5 w-full space-y-0.5">
                {card.intern_code && (
                  <p className="inline-block rounded-md border border-border bg-slate-50 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-foreground">
                    {card.intern_code}
                  </p>
                )}
                <h2 className="pt-0.5 text-[15px] font-semibold tracking-tight text-foreground">
                  {card.full_name}
                </h2>
                <p className="text-xs font-medium text-muted-foreground">
                  {card.school}
                </p>
                <p className="text-[11px] text-muted-foreground/85">
                  {card.course}
                </p>
              </div>
            </div>

            {/* Front footer with pass status and flip cue */}
            <div className="flex items-center justify-between border-t border-border bg-slate-50/80 px-4 py-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-muted-foreground">
                <span
                  className={cn(
                    "size-1.5 rounded-full",
                    activeQr ? "bg-emerald-500" : "bg-amber-500",
                  )}
                />
                {activeQr ? "Active QR Pass" : "Inactive Pass"}
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-primary transition-colors group-hover:text-[var(--dswd-navy)]">
                <RotateCw className="size-3" />
                Flip card
              </span>
            </div>
          </article>

          {/* BACK FACE — Holder contact, OJT validity, and official agency notice */}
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
            <div className="flex items-center justify-between gap-2 bg-[var(--dswd-navy)] px-4 py-1.5 text-white">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white">
                Official Pass Information
              </p>
              {card.intern_code && (
                <span className="rounded bg-white/14 px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums text-blue-100">
                  {card.intern_code}
                </span>
              )}
            </div>

            {/* Back details */}
            <div className="flex flex-1 flex-col justify-between gap-2.5 px-4 py-3">
              <div className="space-y-2">
                {/* Pass validity pill */}
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium",
                    activeQr
                      ? "border-emerald-200 bg-emerald-50/70 text-emerald-800"
                      : "border-amber-200 bg-amber-50 text-amber-800",
                  )}
                >
                  {activeQr ? (
                    <ShieldCheck className="size-3.5 shrink-0 text-emerald-600" />
                  ) : (
                    <ShieldAlert className="size-3.5 shrink-0 text-amber-600" />
                  )}
                  <span>
                    {activeQr
                      ? "Verified for DSWD Kiosk Scanning"
                      : "QR Pass Currently Inactive"}
                  </span>
                </div>

                {/* Holder contact & OJT program metadata */}
                <dl className="divide-y divide-border/70 rounded-lg border border-border bg-slate-50/60 px-3 text-[11px]">
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <dt className="shrink-0 text-muted-foreground">Contact</dt>
                    <dd className="truncate font-medium tabular-nums text-foreground">
                      {profile?.contact_number || "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <dt className="shrink-0 text-muted-foreground">Email</dt>
                    <dd className="truncate font-medium text-foreground">
                      {email || "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <dt className="shrink-0 text-muted-foreground">
                      OJT Program
                    </dt>
                    <dd className="font-semibold tabular-nums text-foreground">
                      {profile
                        ? `${profile.required_hours} hours · ${profile.ojt_status === "completed" ? "Completed" : "Ongoing"}`
                        : "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <dt className="shrink-0 text-muted-foreground">
                      OJT Period
                    </dt>
                    <dd className="truncate tabular-nums text-foreground">
                      {profile
                        ? `${formatManilaDate(profile.start_date)} – ${profile.expected_end_date ? formatManilaDate(profile.expected_end_date) : "Ongoing"}`
                        : "—"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 py-1.5">
                    <dt className="shrink-0 text-muted-foreground">
                      QR Issued
                    </dt>
                    <dd className="truncate tabular-nums text-foreground">
                      {activeQr
                        ? formatManilaDateTime(activeQr.issued_at)
                        : "Not active"}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Official agency notice and authorization */}
              <div className="rounded-lg border border-border/80 bg-slate-50/70 px-3 py-2 text-[10.5px] leading-snug text-muted-foreground">
                <p className="font-semibold text-foreground">
                  Property of DSWD
                </p>
                <p className="mt-0.5">
                  Non-transferable and valid only for official DSWD OJT
                  attendance logging. If found, return immediately to the DSWD
                  OJT Administrator.
                </p>
                <p className="mt-1.5 border-t border-border/70 pt-1 text-[10px] font-medium text-foreground/80">
                  Authorized by DSWD OJT Administrator
                </p>
              </div>
            </div>

            {/* Back footer */}
            <div className="flex items-center justify-between border-t border-border bg-slate-50/80 px-4 py-2 text-[11px]">
              <span className="font-medium text-muted-foreground">
                Present front QR at kiosk
              </span>
              <span className="inline-flex items-center gap-1 font-medium text-primary transition-colors group-hover:text-[var(--dswd-navy)]">
                <RotateCw className="size-3" />
                Show QR
              </span>
            </div>
          </article>
        </div>
      </button>
    </div>
  );
}
