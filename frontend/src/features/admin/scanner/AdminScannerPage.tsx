import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  QrCode,
  ScanLine,
} from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useMemo, useState } from "react";
import { PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { RecentScansCard } from "@/features/admin/scanner/components/RecentScansCard";
import {
  adminFailedScansQueryOptions,
  adminScannerRecentQueryOptions,
  adminScannerSessionQueryOptions,
  buildFixedScannerUrl,
} from "@/lib/api/endpoints/scanner";
import { ApiError } from "@/lib/api/errors";
import { formatManilaDateTime } from "@/lib/date/manila";
import { cn } from "@/lib/utils";

/* Admin QR Scanner page: fixed no-expiry coded kiosk link, today's summary, and live recent scan feed */
export function AdminScannerPage() {
  const { data: scannerSession } = useQuery({
    ...adminScannerSessionQueryOptions(),
  });
  const scannerUrl = useMemo(
    () => buildFixedScannerUrl(scannerSession?.kiosk_code),
    [scannerSession?.kiosk_code],
  );
  const [showQrCode, setShowQrCode] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  /* Poll today's recent QR scans every 5s */
  const {
    data: recentScans = [],
    isLoading: isRecentLoading,
    error: recentError,
  } = useQuery({
    ...adminScannerRecentQueryOptions(),
    refetchInterval: 5_000,
  });

  /* Poll persisted failed/invalid/rate-limited QR scan attempts (TC-99, TC-141) */
  const {
    data: failedScansPage,
    isLoading: isFailedLoading,
    isError: isFailedError,
    refetch: refetchFailed,
  } = useQuery({
    ...adminFailedScansQueryOptions(10),
    refetchInterval: 15_000,
  });
  const failedScans = failedScansPage?.data ?? [];

  /* Compute today's scan summary metrics for the snapshot card */
  const scanSummary = useMemo(() => {
    let recorded = 0;
    let late = 0;
    let issues = 0;

    for (const scan of recentScans) {
      if (scan.state === "success") {
        recorded += 1;
        if (scan.is_late) late += 1;
      } else {
        issues += 1;
      }
    }

    return {
      total: recentScans.length,
      recorded,
      late,
      issues,
    };
  }, [recentScans]);

  const lastScanAt = recentScans[0]?.recorded_at ?? null;

  /* Copy fixed public scanner URL to clipboard with short visual confirmation */
  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(scannerUrl);
      setActionError(null);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setActionError(
        "Clipboard access blocked. Select and copy the link manually.",
      );
    }
  };

  const displayError =
    actionError ??
    (recentError instanceof ApiError
      ? recentError.message
      : recentError
        ? "Unable to load recent attendance scans."
        : null);

  /* Summary KPI items for today's scan snapshot card */
  const summaryStats = [
    {
      key: "total",
      label: "Total Scans",
      count: scanSummary.total,
      accentClass: "text-foreground",
    },
    {
      key: "recorded",
      label: "Recorded",
      count: scanSummary.recorded,
      accentClass:
        "text-[color-mix(in_srgb,var(--status-success)_68%,var(--dswd-navy))]",
    },
    {
      key: "late",
      label: "Late",
      count: scanSummary.late,
      accentClass:
        "text-[color-mix(in_srgb,var(--status-warning)_48%,var(--dswd-navy))]",
    },
    {
      key: "issues",
      label: "Issues",
      count: scanSummary.issues,
      accentClass: "text-destructive",
    },
  ];

  return (
    <div className="space-y-4">
      <PageHeader title="QR Scanner" className="items-center pb-3" />

      {/* Screen-reader live region for clipboard announcements */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {copied ? "Scanner link copied to clipboard." : ""}
      </div>

      {displayError && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{displayError}</span>
        </div>
      )}

      {/* Single-column full-width admin scanner workspace */}
      <div className="space-y-4">
        {/* Top section: 2-column split separating Fixed Kiosk Link from Today's Scan Snapshot */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Left column: Fixed no-expiry kiosk scanner URL and quick handoff actions */}
          <Card className="flex flex-col lg:col-span-6">
            <CardHeader className="border-b border-border/60 pb-3">
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-center gap-2.5">
                  <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <ScanLine className="size-4" aria-hidden="true" />
                  </div>
                  <div>
                    <CardTitle className="text-sm font-semibold">
                      Kiosk Scanner
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Fixed scanner URL &middot; No expiry
                    </CardDescription>
                  </div>
                </div>

                <Badge className="border-[var(--status-success)]/30 bg-[var(--status-success)]/10 text-[color-mix(in_srgb,var(--status-success)_80%,black)] hover:bg-[var(--status-success)]/10">
                  <span className="mr-1.5 inline-block size-1.5 rounded-full bg-[var(--status-success)]" />
                  Active
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col justify-between space-y-3.5 pt-3.5">
              <div className="space-y-3">
                <input
                  type="text"
                  readOnly
                  aria-label="Fixed scanner URL"
                  value={scannerUrl}
                  onFocus={(event) => event.currentTarget.select()}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 font-mono text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />

                <div className="grid grid-cols-3 gap-2">
                  <Button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="h-9 cursor-pointer gap-1.5 px-2.5 text-xs"
                  >
                    {copied ? (
                      <>
                        <Check className="size-3.5" aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="size-3.5" aria-hidden="true" />
                        Copy Link
                      </>
                    )}
                  </Button>

                  <a
                    href={scannerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    Open
                  </a>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setShowQrCode((prev) => !prev)}
                    aria-expanded={showQrCode}
                    className="h-9 cursor-pointer gap-1.5 px-2.5 text-xs"
                  >
                    <QrCode className="size-3.5" aria-hidden="true" />
                    {showQrCode ? "Hide QR" : "Show QR"}
                  </Button>
                </div>

                {showQrCode && (
                  <div className="flex flex-col items-center gap-1.5 rounded-md border border-border bg-white p-3">
                    <QRCodeSVG
                      value={scannerUrl}
                      size={132}
                      level="M"
                      includeMargin={false}
                    />
                    <p className="text-xs font-medium text-muted-foreground">
                      Scan with kiosk tablet or phone camera to open
                    </p>
                  </div>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-x-3 gap-y-2 rounded-lg border border-border bg-muted/30 px-3.5 py-2.5 text-xs">
                <div>
                  <dt className="text-muted-foreground">Expiry</dt>
                  <dd className="mt-0.5 font-medium text-foreground">
                    No expiry
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Last Scan</dt>
                  <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                    {lastScanAt ? formatManilaDateTime(lastScanAt) : "None yet"}
                  </dd>
                </div>
              </dl>
            </CardContent>
          </Card>

          {/* Right column: Live breakdown of today's recorded kiosk scans */}
          <Card className="flex flex-col lg:col-span-6">
            <CardHeader className="border-b border-border/60 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                  <Activity className="size-4" aria-hidden="true" />
                </div>
                <div>
                  <CardTitle className="text-sm font-semibold">
                    Today&apos;s Scan Summary
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Live breakdown of today&apos;s recorded kiosk scans
                  </CardDescription>
                </div>
              </div>
            </CardHeader>

            <CardContent className="flex flex-1 flex-col justify-between space-y-3.5 pt-3.5">
              <dl className="grid grid-cols-2 gap-2.5">
                {summaryStats.map((stat) => (
                  <div
                    key={stat.key}
                    className="flex flex-col items-start rounded-lg border border-border bg-muted/25 p-3"
                  >
                    <dt className="text-xs text-muted-foreground">
                      {stat.label}
                    </dt>
                    <dd
                      className={cn(
                        "mt-1 text-lg font-semibold tabular-nums",
                        stat.accentClass,
                      )}
                    >
                      {stat.count}
                    </dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        </div>

        {/* Bottom section: Streamlined chronological recent scans feed */}
        <RecentScansCard scans={recentScans} isLoading={isRecentLoading} />

        {/* Persisted failed, invalid, and rate-limited QR scan attempts (TC-99, TC-141) */}
        <Card data-testid="failed-scans-card">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-border/60 pb-3">
            <div>
              <CardTitle className="text-sm font-semibold">
                Failed Scan Attempts
              </CardTitle>
              <CardDescription className="text-xs">
                Recent invalid, rejected, or rate-limited QR scan attempts
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 cursor-pointer text-xs"
              onClick={() => void refetchFailed()}
            >
              Refresh
            </Button>
          </CardHeader>
          <CardContent className="pt-3">
            {isFailedLoading ? (
              <p className="text-xs text-muted-foreground">
                Loading failed scan attempts...
              </p>
            ) : isFailedError ? (
              <p className="text-xs text-destructive">
                Unable to load failed scan attempts. Click Refresh to retry.
              </p>
            ) : failedScans.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No failed or invalid scan attempts recorded.
              </p>
            ) : (
              <ul className="divide-y divide-border/60 text-xs">
                {failedScans.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-2"
                  >
                    <div className="min-w-0">
                      <p className="font-medium text-foreground">
                        {entry.intern_name
                          ? `${entry.intern_name}${entry.intern_code ? ` (${entry.intern_code})` : ""}`
                          : entry.token_preview
                            ? `Token: ${entry.token_preview}`
                            : "Unknown QR"}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {entry.work_date} · {entry.recorded_time}
                        {entry.ip_address ? ` · ${entry.ip_address}` : ""}
                      </p>
                    </div>
                    <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                      {entry.reason.replace(/_/g, " ")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
