import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  scannerBootstrapQueryOptions,
  setKioskLocked,
} from "@/lib/api/endpoints/scanner";

const SERVER_TIME_RESYNC_MS = 5 * 60_000;

export interface ServerTimeAnchor {
  serverMs: number;
  perfMs: number;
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
export function useKioskSession() {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [serverTimeAnchor, setServerTimeAnchor] =
    useState<ServerTimeAnchor | null>(null);

  /* Lock this browser/tab to kiosk mode immediately so navigating to /admin or /login returns 403 */
  useEffect(() => {
    setKioskLocked();
  }, []);

  /* Load active work schedule, recent scans, and authoritative server time on /scanner */
  const {
    data: bootstrapData,
    dataUpdatedAt,
    error: bootstrapError,
    isSuccess: isBootstrapReady,
    isFetching: isBootstrapFetching,
    refetch: refetchBootstrap,
  } = useQuery({
    ...scannerBootstrapQueryOptions(),
    refetchInterval: SERVER_TIME_RESYNC_MS,
  });

  /* Anchor kiosk clock to server timestamp using monotonic performance.now() */
  useEffect(() => {
    if (!bootstrapData) return;

    const parsedServerMs =
      typeof bootstrapData.server_timestamp_ms === "number" &&
      Number.isFinite(bootstrapData.server_timestamp_ms)
        ? bootstrapData.server_timestamp_ms
        : bootstrapData.server_time
          ? Date.parse(bootstrapData.server_time)
          : Number.NaN;

    if (!Number.isNaN(parsedServerMs)) {
      setServerTimeAnchor({
        serverMs: parsedServerMs,
        perfMs: performance.now(),
      });
    }
  }, [bootstrapData, dataUpdatedAt]);

  const activeSchedule = bootstrapData?.active_schedule ?? null;
  const isBootstrapConnectionError = Boolean(bootstrapError);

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
    handleToggleFullscreen,
    isBootstrapConnectionError,
    isBootstrapFetching,
    isBootstrapReady,
    isFullscreen,
    isOnline,
    refetchBootstrap,
    serverTimeAnchor,
  };
}
