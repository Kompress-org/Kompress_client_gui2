import { invoke } from "@/shared/api/transport";

export type QrDecodeResult = {
  text: string;
  engine: "native" | "rxing";
};

type NativeBarcodeDetector = {
  detect: (source: CanvasImageSource) => Promise<Array<{ rawValue?: string }>>;
};

type NativeBarcodeDetectorCtor = {
  new (options?: { formats?: string[] }): NativeBarcodeDetector;
  getSupportedFormats?: () => Promise<string[]>;
};

let nativeDetectorPromise: Promise<NativeBarcodeDetector | null> | null = null;

async function getNativeDetector(): Promise<NativeBarcodeDetector | null> {
  if (nativeDetectorPromise) return nativeDetectorPromise;
  nativeDetectorPromise = (async () => {
    const ctor = (globalThis as { BarcodeDetector?: NativeBarcodeDetectorCtor }).BarcodeDetector;
    if (!ctor) return null;
    try {
      if (typeof ctor.getSupportedFormats === "function") {
        const formats = await ctor.getSupportedFormats();
        if (!formats.includes("qr_code")) return null;
      }
      return new ctor({ formats: ["qr_code"] });
    } catch {
      return null;
    }
  })();
  return nativeDetectorPromise;
}

/**
 * Decodes a QR code directly from an encoded image file (JPEG, PNG, WebP, BMP,
 * GIF) using the pure-Rust `rxing` + `image` backend in `src-tauri`. Works
 * identically across Android, iOS, and desktop without canvas downsampling loss.
 */
export async function decodeQrFromImageFile(file: File): Promise<QrDecodeResult | null> {
  const buffer = await file.arrayBuffer();
  const bytes = Array.from(new Uint8Array(buffer));
  const result = await invoke<QrDecodeResult | null>("decode_qr_image", { bytes });
  if (!result || !result.text) return null;
  return result;
}

/**
 * Decodes a QR code from a live camera `<video>` frame. Uses the browser's
 * native `BarcodeDetector` fast-path when available (zero IPC on Android
 * Chromium WebView), and falls back to Rust `rxing` via `decode_qr_luma` on
 * iOS WKWebView and desktop WebKitGTK.
 */
export async function decodeQrFromVideoFrame(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
): Promise<QrDecodeResult | null> {
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (width <= 0 || height <= 0) return null;

  const native = await getNativeDetector();
  if (native) {
    try {
      const detected = await native.detect(video);
      const raw = detected.find((item) => typeof item.rawValue === "string" && item.rawValue.length > 0)?.rawValue;
      if (raw) return { text: raw, engine: "native" };
    } catch {
      // Fall through to Rust rxing decoder.
    }
  }

  const maxDim = 960;
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const targetW = Math.max(1, Math.round(width * scale));
  const targetH = Math.max(1, Math.round(height * scale));
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(video, 0, 0, targetW, targetH);

  const rgba = ctx.getImageData(0, 0, targetW, targetH).data;
  const pixelCount = targetW * targetH;
  const luma = new Array<number>(pixelCount);
  for (let i = 0, p = 0; i < pixelCount; i++, p += 4) {
    luma[i] = (77 * rgba[p] + 150 * rgba[p + 1] + 29 * rgba[p + 2]) >> 8;
  }

  const result = await invoke<QrDecodeResult | null>("decode_qr_luma", {
    width: targetW,
    height: targetH,
    luma,
  });
  if (!result || !result.text) return null;
  return result;
}

/**
 * Decompresses and verifies a Slovak Pay by Square QR string in Rust using
 * `data-encoding`, `lzma-rust2`, and `crc32fast`, returning the raw UTF-8 TSV.
 */
export async function decodePayBySquareTsv(raw: string): Promise<string | null> {
  return invoke<string | null>("decode_pay_by_square", { raw });
}
