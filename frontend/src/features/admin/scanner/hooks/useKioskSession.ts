import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api/errors";
import {
  scannerBootstrapQueryOptions,
  setKioskLocked,
} from "@/lib/api/endpoints/scanner";

const SERVER_TIME_RESYNC_MS = 5 * 60_000;
export const MAX_CLOCK_DRIFT_MS = 2 * 60_000;

export interface ServerTimeAnchor {
  serverMs: number;
  perfMs: number;
}

export interface ClockAlert {
  kind: "unavailable" | "drift";
  message: string;
  driftSeconds?: number;
}

/* Compute current server time from monotonic performance.now() so OS clock changes cannot skew it */
export function getAnchoredServerDate(
  anchor: ServerTimeAnchor | null,
): Date | null {
  if (!anchor) return null;
  const elapsedMs = Math.max(0, performance.now() - anchor.perfMs);
  return new Date(anchor.serverMs + elapsedMs);
}

/* Manage fixed kiosk bootstrap data, server clock anchor, wake lock, fullscreen toggle, and online/offline connectivity */
export function useKioskSession(kioskCode?: string) {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [serverTimeAnchor, setServerTimeAnchor] =
    useState<ServerTimeAnchor | null>(null);
  const [clockAlert, setClockAlert] = useState<ClockAlert | null>(null);

  /* Lock this browser/tab to kiosk mode once authorized (for coded URLs, wait until code is verified) */
  useEffect(() => {
    if (!kioskCode) {
      setKioskLocked("/scanner");
    }
  }, [kioskCode]);

  /* Load active work schedule, recent scans, and authoritative server time on /scanner */
  const {
    data: bootstrapData,
    dataUpdatedAt,
    error: bootstrapError,
    isPending: isBootstrapPending,
    isSuccess: isBootstrapReady,
    isFetching: isBootstrapFetching,
    refetch: refetchBootstrap,
  } = useQuery({
    ...scannerBootstrapQueryOptions(kioskCode),
    refetchInterval: SERVER_TIME_RESYNC_MS,
    retry: false,
  });

  useEffect(() => {
    if (kioskCode && isBootstrapReady) {
      setKioskLocked(`/scanner/${encodeURIComponent(kioskCode)}`);
    }
  }, [kioskCode, isBootstrapReady]);

  /* Anchor kiosk clock to server timestamp using monotonic performance.now() and detect clock drift/failure (TC-179) */
  useEffect(() => {
    if (!bootstrapData) return;

    const parsedServerMs =
      typeof bootstrapData.server_timestamp_ms === "number" &&
      Number.isFinite(bootstrapData.server_timestamp_ms)
        ? bootstrapData.server_timestamp_ms
        : bootstrapData.server_time
          ? Date.parse(bootstrapData.server_time)
          : Number.NaN;

    if (Number.isNaN(parsedServerMs)) {
      setServerTimeAnchor(null);
      setClockAlert({
        kind: "unavailable",
        message:
          "Authoritative server time is unavailable. Scanning is paused — do not rely on device clock.",
      });
      return;
    }

    setServerTimeAnchor({
      serverMs: parsedServerMs,
      perfMs: performance.now(),
    });

    const driftMs = Math.abs(Date.now() - parsedServerMs);
    if (driftMs > MAX_CLOCK_DRIFT_MS) {
      const driftSeconds = Math.round(driftMs / 1000);
      setClockAlert({
        kind: "drift",
        driftSeconds,
        message:
          "Clock discrepancy detected between kiosk and server. Attendance continues using authoritative server time — check server/device clock sync.",
      });
    } else {
      setClockAlert(null);
    }
  }, [bootstrapData, dataUpdatedAt]);

  const activeSchedule = bootstrapData?.active_schedule ?? null;
  const isInvalidKioskCode =
    bootstrapError instanceof ApiError && bootstrapError.status === 403;
  const isBootstrapConnectionError =
    Boolean(bootstrapError) && !isInvalidKioskCode;

  /* Keep table laptop screen awake while scanner is open using the Screen Wake Lock API */
  useEffect(() => {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;

    let wakeLock: WakeLockSentinel | null = null;
    let cancelled = false;

    const acquireWakeLock = async () => {
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          await sentinel.release();
          return;
        }
        wakeLock = sentinel;
      } catch {
        // Ignore when browser denies wake lock in background tabs or unsupported contexts.
      }
    };

    void acquireWakeLock();

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible" && !cancelled) {
        void acquireWakeLock();
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (wakeLock) {
        void wakeLock.release().catch(() => undefined);
      }
    };
  }, []);

  /* Track browser fullscreen changes for the kiosk header toggle */
  useEffect(() => {
    if (typeof document === "undefined") return;
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () =>
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
  }, []);

  const handleToggleFullscreen = async () => {
    if (typeof document === "undefined") return;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore if fullscreen is blocked by browser policy.
    }
  };

  /* Browser online/offline status listener per Decision D8; re-sync server clock on reconnect */
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      void refetchBootstrap();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [refetchBootstrap]);

  return {
    activeSchedule,
    clockAlert,
    handleToggleFullscreen,
    isBootstrapConnectionError,
    isBootstrapFetching,
    isBootstrapPending,
    isBootstrapReady,
    isFullscreen,
    isInvalidKioskCode,
    isOnline,
    refetchBootstrap,
    serverTimeAnchor,
  };
}
