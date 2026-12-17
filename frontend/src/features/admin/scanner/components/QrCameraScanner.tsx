import { Html5Qrcode, type CameraDevice } from "html5-qrcode";
import { Camera, CameraOff, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";

interface QrCameraScannerProps {
  isPaused: boolean;
  onScan: (decodedText: string) => void;
  onCamerasLoaded?: (cameras: CameraDevice[], activeId: string) => void;
  selectedCameraId?: string;
  retrySignal?: number;
}

type CameraStatus =
  | "initializing"
  | "active"
  | "permission_denied"
  | "no_camera"
  | "error";

export function QrCameraScanner({
  isPaused,
  onScan,
  onCamerasLoaded,
  selectedCameraId: externalCameraId = "",
  retrySignal = 0,
}: QrCameraScannerProps) {
  const readerId = `qr-reader-${useId().replace(/:/g, "")}`;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const runIdRef = useRef(0);
  const stopPromiseRef = useRef<Promise<void>>(Promise.resolve());
  const isPausedRef = useRef(isPaused);
  const onScanRef = useRef(onScan);
  const onCamerasLoadedRef = useRef(onCamerasLoaded);

  const [cameraStatus, setCameraStatus] =
    useState<CameraStatus>("initializing");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [localRetry, setLocalRetry] = useState(0);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    onCamerasLoadedRef.current = onCamerasLoaded;
  }, [onCamerasLoaded]);

  /* Serialize scanner teardown so StrictMode remounts and camera switches never collide */
  const stopScanner = useCallback((): Promise<void> => {
    const next = stopPromiseRef.current.then(async () => {
      const instance = scannerRef.current;
      scannerRef.current = null;
      if (!instance) return;
      try {
        if (instance.isScanning) {
          await instance.stop();
        }
        instance.clear();
      } catch {
        // Ignore teardown errors if the video element was already removed.
      }
    });
    stopPromiseRef.current = next;
    return next;
  }, []);

  /* Initialize available cameras and start full-viewport live QR decoding */
  useEffect(() => {
    const runId = ++runIdRef.current;

    async function bootCamera() {
      setCameraStatus("initializing");
      setErrorMessage("");

      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        if (runId !== runIdRef.current) return;
        setCameraStatus("no_camera");
        setErrorMessage(
          "Camera API is unavailable in this browser or requires HTTPS / localhost.",
        );
        return;
      }

      try {
        await stopScanner();
        if (runId !== runIdRef.current) return;

        const devices = await Html5Qrcode.getCameras();
        if (runId !== runIdRef.current) return;

        if (!devices || devices.length === 0) {
          onCamerasLoadedRef.current?.([], "");
          setCameraStatus("no_camera");
          setErrorMessage(
            "No camera was detected on this device. Connect or enable a webcam and click Retry Camera.",
          );
          return;
        }

        const chosenId =
          externalCameraId && devices.some((d) => d.id === externalCameraId)
            ? externalCameraId
            : devices[0].id;

        onCamerasLoadedRef.current?.(devices, chosenId);

        const html5Qr = new Html5Qrcode(readerId, {
          verbose: false,
          // Use browser-native hardware-accelerated BarcodeDetector when available (Chrome/Edge/Brave).
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
        });
        scannerRef.current = html5Qr;

        await html5Qr.start(
          chosenId,
          {
            // 5 decode checks/sec (~200ms response) keeps CPU light while the <video> stream runs smoothly at 30fps.
            fps: 5,
            qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
              const edge = Math.min(viewfinderWidth, viewfinderHeight);
              const boxSize = Math.max(
                160,
                Math.min(480, Math.floor(edge * 0.58)),
              );
              return { width: boxSize, height: boxSize };
            },
            videoConstraints: {
              deviceId: { exact: chosenId },
              width: { ideal: 640 },
              height: { ideal: 480 },
              frameRate: { ideal: 30 },
            },
          },
          (decodedText) => {
            if (isPausedRef.current) return;
            const trimmed = decodedText.trim();
            if (trimmed) {
              onScanRef.current(trimmed);
            }
          },
          () => {
            // Frame had no QR code; normal during continuous kiosk scanning.
          },
        );

        if (runId !== runIdRef.current) {
          await stopScanner();
          return;
        }

        setCameraStatus("active");
      } catch (err) {
        if (runId !== runIdRef.current) return;

        const message = err instanceof Error ? err.message : String(err);
        const lower = message.toLowerCase();
        if (
          lower.includes("permission") ||
          lower.includes("notallowederror") ||
          lower.includes("denied")
        ) {
          setCameraStatus("permission_denied");
          setErrorMessage(
            "Camera permission was denied. Allow camera access in your browser address bar, then click Retry Camera.",
          );
        } else if (
          lower.includes("notfounderror") ||
          lower.includes("no camera")
        ) {
          setCameraStatus("no_camera");
          setErrorMessage("No camera was detected on this device.");
        } else {
          setCameraStatus("error");
          setErrorMessage(
            message ||
              "Unable to start the camera. Close other apps using the webcam and retry.",
          );
        }
      }
    }

    void bootCamera();

    return () => {
      runIdRef.current += 1;
      void stopScanner();
    };
  }, [readerId, externalCameraId, retrySignal, localRetry, stopScanner]);

  /* html5-qrcode fixes its decode region in pixels at start; restart after a real resize
     (fullscreen, window resize, rotation) so the region stays centered under the HUD box */
  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;

    let baseline: { w: number; h: number } | null = null;
    let timer: number | undefined;
    const observer = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (!baseline) {
        baseline = { w, h };
        return;
      }
      if (Math.abs(w - baseline.w) < 8 && Math.abs(h - baseline.h) < 8) return;
      baseline = { w, h };
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLocalRetry((n) => n + 1), 400);
    });
    observer.observe(el);

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[#051029] [container-type:size]"
    >
      {/* Edge-to-edge mirrored live video. Video box keeps the stream's aspect ratio (cover via
          min-size + centering) because html5-qrcode maps its decode region with separate X/Y
          ratios; object-cover stretched the decoded crop and broke ZXing finder detection. */}
      <div
        id={readerId}
        className="h-full w-full [&_#qr-shaded-region]:!hidden [&_video]:!absolute [&_video]:!left-1/2 [&_video]:!top-1/2 [&_video]:!h-auto [&_video]:!w-auto [&_video]:!min-h-full [&_video]:!min-w-full [&_video]:!max-w-none [&_video]:!-translate-x-1/2 [&_video]:!-translate-y-1/2 [&_video]:!-scale-x-100"
      />

      {/* Minimal viewfinder HUD: subtle vignette cutout, crisp SVG corners, and scan beam */}
      {cameraStatus === "active" && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-4">
          <div
            className="relative aspect-square size-[clamp(11rem,58cqmin,30rem)] max-h-[68%] max-w-[68%] overflow-hidden rounded-2xl"
            style={{ boxShadow: "0 0 0 9999px rgba(5, 16, 41, 0.48)" }}
          >
            {/* Crisp corner brackets */}
            <svg
              aria-hidden="true"
              viewBox="0 0 256 256"
              fill="none"
              className="h-full w-full text-white"
            >
              <path
                d="M42 6H18A12 12 0 0 0 6 18v24M214 6h24a12 12 0 0 1 12 12v24M42 250H18a12 12 0 0 1-12-12v-24M214 250h24a12 12 0 0 0 12-12v-24"
                stroke="currentColor"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
            </svg>

            {/* Smooth GPU-composited scanning laser beam */}
            {!isPaused && (
              <div className="animate-scanner-beam absolute inset-x-3 top-0 h-0.5 rounded-full bg-gradient-to-r from-transparent via-[#38BDF8] to-transparent shadow-[0_0_12px_2px_rgba(56,189,248,0.75)]" />
            )}
          </div>
        </div>
      )}

      {cameraStatus === "initializing" && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 bg-[#051029]/95 p-6 text-center text-white">
          <Camera className="size-8 animate-pulse text-[#9BB5DF]" />
          <p className="text-sm font-medium">Starting camera...</p>
        </div>
      )}

      {(cameraStatus === "permission_denied" ||
        cameraStatus === "no_camera" ||
        cameraStatus === "error") && (
        <div
          role="alert"
          className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 bg-[#051029]/95 p-6 text-center text-white"
        >
          <div className="flex size-12 items-center justify-center rounded-full bg-red-500/15 text-red-400">
            <CameraOff className="size-6" />
          </div>
          <div className="max-w-sm space-y-1">
            <p className="text-sm font-semibold">
              {cameraStatus === "permission_denied"
                ? "Camera Permission Required"
                : cameraStatus === "no_camera"
                  ? "No Camera Detected"
                  : "Camera Error"}
            </p>
            <p className="text-xs leading-relaxed text-[#9BB5DF]">
              {errorMessage}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setLocalRetry((n) => n + 1)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-white transition-colors hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-primary/40"
          >
            <RefreshCw className="size-3.5" />
            Retry Camera
          </button>
        </div>
      )}
    </div>
  );
}
