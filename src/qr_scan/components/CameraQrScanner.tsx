import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Camera, ImagePlus, RefreshCw, Square, Upload } from "lucide-react";
import { translate as tr } from "@/i18n";
import { decodeQrFromImageFile, decodeQrFromVideoFrame, type QrDecodeResult } from "@/qr_scan/lib/qrImageDecoder";
import { ErrorAlert } from "@/shared/layout/FeedbackAlert";
import { Button } from "@/shared/ui/button";

type CameraQrScannerProps = {
  onDecoded: (result: QrDecodeResult, previewUrl: string | null) => void | Promise<boolean>;
  disabled?: boolean;
};

type FacingMode = "environment" | "user";

export function CameraQrScanner({ onDecoded, disabled = false }: CameraQrScannerProps) {
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraStarting, setCameraStarting] = useState(false);
  const [facingMode, setFacingMode] = useState<FacingMode>("environment");
  const [decodingImage, setDecodingImage] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scanTimerRef = useRef<number | null>(null);
  const scanningFrameRef = useRef(false);
  const cameraPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activePreviewUrlRef = useRef<string | null>(null);

  const stopCamera = useCallback(() => {
    if (scanTimerRef.current !== null) {
      window.clearInterval(scanTimerRef.current);
      scanTimerRef.current = null;
    }
    scanningFrameRef.current = false;
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
    setCameraStarting(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
      if (activePreviewUrlRef.current) {
        URL.revokeObjectURL(activePreviewUrlRef.current);
        activePreviewUrlRef.current = null;
      }
    };
  }, [stopCamera]);

  const latestDecoded = useRef<typeof onDecoded | null>(null);
  useLayoutEffect(() => {
    latestDecoded.current = onDecoded;
    return () => { latestDecoded.current = null; };
  }, [onDecoded]);
  const emitPreviewUrl = useCallback(async (decoded: QrDecodeResult, nextUrl: string | null) => {
    const receive = latestDecoded.current;
    if (!receive || await receive(decoded, nextUrl) === false || !latestDecoded.current) {
      if (nextUrl) URL.revokeObjectURL(nextUrl);
      return;
    }
    if (activePreviewUrlRef.current && activePreviewUrlRef.current !== nextUrl) {
      URL.revokeObjectURL(activePreviewUrlRef.current);
    }
    activePreviewUrlRef.current = nextUrl;
  }, []);

  const decodeFile = useCallback(async (file: File) => {
    setError(null);
    setDecodingImage(true);
    const objectUrl = URL.createObjectURL(file);
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        URL.revokeObjectURL(objectUrl);
        setError(tr("qr-scan-no-code-in-photo"));
        return;
      }
      stopCamera();
      await emitPreviewUrl(decoded, objectUrl);
    } catch {
      URL.revokeObjectURL(objectUrl);
      setError(tr("qr-scan-photo-read-error"));
    } finally {
      setDecodingImage(false);
    }
  }, [emitPreviewUrl, stopCamera]);

  const startCamera = useCallback(async (requestedFacing: FacingMode) => {
    if (disabled) return;
    stopCamera();
    setError(null);

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setError(tr("qr-scan-camera-unavailable"));
      return;
    }

    setCameraStarting(true);
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: requestedFacing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
      } catch {
        // Retry without facingMode constraint on desktop webcams that reject it.
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      setCameraActive(true);
      setCameraStarting(false);
    } catch (err) {
      setCameraStarting(false);
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setError(tr("qr-scan-camera-denied"));
      } else {
        setError(tr("qr-scan-camera-unavailable"));
      }
    }
  }, [disabled, stopCamera]);

  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;
    const video = videoRef.current;
    video.srcObject = streamRef.current;
    void video.play().catch(() => {});

    const canvas = canvasRef.current ?? (canvasRef.current = document.createElement("canvas"));
    scanTimerRef.current = window.setInterval(() => {
      if (scanningFrameRef.current || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return;
      const w = video.videoWidth;
      const h = video.videoHeight;
      if (w <= 0 || h <= 0) return;

      scanningFrameRef.current = true;
      void decodeQrFromVideoFrame(video, canvas)
        .then((decoded) => {
          if (!decoded) return;
          // Capture the video frame as a preview snapshot before stopping the camera.
          let snapshotUrl: string | null = null;
          try {
            const snapCanvas = document.createElement("canvas");
            const scale = Math.min(1, 640 / Math.max(w, h));
            snapCanvas.width = Math.max(1, Math.round(w * scale));
            snapCanvas.height = Math.max(1, Math.round(h * scale));
            const snapCtx = snapCanvas.getContext("2d");
            if (snapCtx) {
              snapCtx.drawImage(video, 0, 0, snapCanvas.width, snapCanvas.height);
              snapshotUrl = snapCanvas.toDataURL("image/jpeg", 0.82);
            }
          } catch {
            snapshotUrl = null;
          }
          stopCamera();
          return emitPreviewUrl(decoded, snapshotUrl);
        })
        .catch(() => {})
        .finally(() => {
          scanningFrameRef.current = false;
        });
    }, 180);

    return () => {
      if (scanTimerRef.current !== null) {
        window.clearInterval(scanTimerRef.current);
        scanTimerRef.current = null;
      }
    };
  }, [cameraActive, emitPreviewUrl, stopCamera]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      if (disabled) return;
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            void decodeFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [decodeFile, disabled]);

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void decodeFile(file);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragActive(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file && file.type.startsWith("image/")) {
      void decodeFile(file);
    }
  };

  const switchCamera = () => {
    const next: FacingMode = facingMode === "environment" ? "user" : "environment";
    setFacingMode(next);
    if (cameraActive) void startCamera(next);
  };

  return (
    <div className="space-y-4">
      {/* Hidden native photo-capture & gallery inputs */}
      <input
        ref={cameraPhotoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        disabled={disabled || decodingImage}
        onChange={handleFileChange}
      />
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        disabled={disabled || decodingImage}
        onChange={handleFileChange}
      />

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          disabled={disabled || decodingImage || cameraStarting}
          onClick={() => cameraPhotoInputRef.current?.click()}
        >
          <Camera />
          {tr("qr-scan-take-photo")}
        </Button>

        {!cameraActive ? (
          <Button
            type="button"
            variant="secondary"
            disabled={disabled || decodingImage || cameraStarting}
            onClick={() => void startCamera(facingMode)}
          >
            <Camera />
            {cameraStarting ? tr("qr-scan-camera-starting") : tr("qr-scan-live-camera")}
          </Button>
        ) : (
          <>
            <Button type="button" variant="destructive" onClick={stopCamera}>
              <Square />
              {tr("qr-scan-stop-camera")}
            </Button>
            <Button type="button" variant="outline" onClick={switchCamera}>
              <RefreshCw />
              {tr("qr-scan-switch-camera")}
            </Button>
          </>
        )}

        <Button
          type="button"
          variant="outline"
          disabled={disabled || decodingImage}
          onClick={() => fileInputRef.current?.click()}
        >
          <ImagePlus />
          {tr("qr-scan-choose-photo")}
        </Button>
      </div>

      {error && <ErrorAlert>{error}</ErrorAlert>}

      {cameraActive ? (
        <div className="relative overflow-hidden rounded-lg border bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="mx-auto max-h-[60vh] w-full object-contain"
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div className="h-52 w-52 max-h-[68%] max-w-[68%] rounded-xl border-2 border-white/85 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)]" />
          </div>
          <div className="pointer-events-none absolute inset-x-0 bottom-3 text-center">
            <span className="rounded-full bg-black/70 px-3 py-1 text-xs text-white">
              {tr("qr-scan-aim-hint")}
            </span>
          </div>
        </div>
      ) : (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            if (!disabled) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!disabled && !decodingImage) fileInputRef.current?.click();
          }}
          role="button"
          tabIndex={0}
          onKeyDown={(event) => {
            if ((event.key === "Enter" || event.key === " ") && !disabled && !decodingImage) {
              event.preventDefault();
              fileInputRef.current?.click();
            }
          }}
          className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-8 text-center transition-colors ${
            dragActive ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/30"
          }`}
        >
          <Upload className="size-7 text-muted-foreground" aria-hidden="true" />
          <div className="text-sm font-medium">
            {decodingImage ? tr("qr-scan-decoding") : tr("qr-scan-drop-prompt")}
          </div>
          <p className="text-xs text-muted-foreground">{tr("qr-scan-drop-hint")}</p>
        </div>
      )}
    </div>
  );
}
