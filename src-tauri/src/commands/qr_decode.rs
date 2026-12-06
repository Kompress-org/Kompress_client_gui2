//! Pure-Rust QR code image decoding backed by `rxing` (ZXing) and `image`.
//! Works identically across Android, iOS, Linux, macOS, and Windows without
//! native platform scanner plugins or browser WebView fallbacks.

use std::io::Read;
use std::sync::LazyLock;

use data_encoding::{BASE32HEX_NOPAD, Encoding};
use image::imageops::FilterType;
use image::{GrayImage, ImageFormat};
use rxing::common::{GlobalHistogramBinarizer, HybridBinarizer};
use rxing::qrcode::QRCodeReader;
use rxing::{BinaryBitmap, DecodeHints, Luma8Source, LuminanceSource, Reader};

/// Maximum accepted encoded image payload (25 MiB).
const MAX_IMAGE_BYTES: usize = 25 * 1024 * 1024;
/// Maximum decompressed Pay by Square payload size (64 KiB).
const MAX_PAY_BY_SQUARE_BYTES: usize = 64 * 1024;

static PAY_BY_SQUARE_BASE32HEX: LazyLock<Encoding> = LazyLock::new(|| {
    let mut spec = BASE32HEX_NOPAD.specification();
    spec.check_trailing_bits = false;
    spec.encoding().expect("valid base32hex specification")
});
/// Smartphone photos above this dimension are first tried downscaled for speed
/// and noise reduction, then retried at full resolution for small corner QRs.
const DOWNSCALE_THRESHOLD_PX: u32 = 1600;
const DOWNSCALE_TARGET_PX: u32 = 1400;

#[derive(Debug, Clone, serde::Serialize)]
pub struct QrDecodeOutput {
    pub text: String,
    pub engine: &'static str,
}

fn try_decode_source<LS: LuminanceSource>(
    source: LS,
    hints: &DecodeHints,
) -> Option<String> {
    let mut reader = QRCodeReader::new();
    let mut bitmap = BinaryBitmap::new(HybridBinarizer::new(source));
    reader
        .decode_with_hints(&mut bitmap, hints)
        .ok()
        .map(|res| res.getText().to_string())
}

fn try_decode_global<LS: LuminanceSource>(
    source: LS,
    hints: &DecodeHints,
) -> Option<String> {
    let mut reader = QRCodeReader::new();
    let mut bitmap = BinaryBitmap::new(GlobalHistogramBinarizer::new(source));
    reader
        .decode_with_hints(&mut bitmap, hints)
        .ok()
        .map(|res| res.getText().to_string())
}

pub fn decode_qr_luma_buffer(
    width: u32,
    height: u32,
    luma: Vec<u8>,
) -> Result<Option<QrDecodeOutput>, String> {
    if width == 0 || height == 0 {
        return Err("Image dimensions must be positive".to_string());
    }
    let expected = (width as usize)
        .checked_mul(height as usize)
        .ok_or_else(|| "Image dimensions overflow".to_string())?;
    if luma.len() != expected {
        return Err(format!(
            "Expected {expected} luma bytes for {width}x{height}, got {}",
            luma.len()
        ));
    }

    let mut hints = DecodeHints::default();
    hints.TryHarder = Some(true);
    hints.AlsoInverted = Some(true);

    // 1. HybridBinarizer (best for real-world photos with shadows/gradients)
    let src_hybrid = Luma8Source::new(luma.clone(), width, height)
        .map_err(|err| format!("Invalid luma buffer: {err}"))?;
    if let Some(text) = try_decode_source(src_hybrid, &hints) {
        return Ok(Some(QrDecodeOutput {
            text,
            engine: "rxing",
        }));
    }

    // 2. GlobalHistogramBinarizer (best for clean or low-contrast images)
    let src_global = Luma8Source::new(luma.clone(), width, height)
        .map_err(|err| format!("Invalid luma buffer: {err}"))?;
    if let Some(text) = try_decode_global(src_global, &hints) {
        return Ok(Some(QrDecodeOutput {
            text,
            engine: "rxing",
        }));
    }

    // 3. Explicit inverted pass (white modules on dark background)
    let mut src_inv = Luma8Source::new(luma, width, height)
        .map_err(|err| format!("Invalid luma buffer: {err}"))?;
    src_inv.invert();
    if let Some(text) = try_decode_source(src_inv, &hints) {
        return Ok(Some(QrDecodeOutput {
            text,
            engine: "rxing",
        }));
    }

    Ok(None)
}

fn decode_gray_image(gray: &GrayImage) -> Result<Option<QrDecodeOutput>, String> {
    decode_qr_luma_buffer(gray.width(), gray.height(), gray.as_raw().clone())
}

pub fn decode_qr_image_bytes(bytes: &[u8]) -> Result<Option<QrDecodeOutput>, String> {
    if bytes.is_empty() {
        return Err("Image data is empty".to_string());
    }
    if bytes.len() > MAX_IMAGE_BYTES {
        return Err("Image exceeds 25 MiB limit".to_string());
    }

    let format = image::guess_format(bytes).ok();
    let img = match format {
        Some(fmt) if matches!(fmt, ImageFormat::Png | ImageFormat::Jpeg | ImageFormat::WebP | ImageFormat::Bmp | ImageFormat::Gif) => {
            image::load_from_memory_with_format(bytes, fmt)
                .map_err(|err| format!("Failed to decode image: {err}"))?
        }
        _ => image::load_from_memory(bytes)
            .map_err(|err| format!("Failed to decode image: {err}"))?,
    };

    let gray = img.to_luma8();
    let max_dim = gray.width().max(gray.height());

    // Pass 1: downscaled copy for large smartphone photos (faster + suppresses sensor noise)
    if max_dim > DOWNSCALE_THRESHOLD_PX {
        let scale = DOWNSCALE_TARGET_PX as f32 / max_dim as f32;
        let new_w = ((gray.width() as f32 * scale).round() as u32).max(1);
        let new_h = ((gray.height() as f32 * scale).round() as u32).max(1);
        let resized = image::imageops::resize(&gray, new_w, new_h, FilterType::Triangle);
        if let Some(found) = decode_gray_image(&resized)? {
            return Ok(Some(found));
        }
    }

    // Pass 2: full resolution (handles small/dense QRs on full A4 invoice pages)
    decode_gray_image(&gray)
}

/// Decodes a Base32hex Pay by Square QR string into its verified UTF-8 TSV
/// string using `data-encoding`, `lzma-rust2`, and `crc32fast`.
pub fn decode_pay_by_square_tsv(raw: &str) -> Option<String> {
    let trimmed = raw.trim();
    if trimmed.len() < 16 {
        return None;
    }
    let upper = trimmed.to_ascii_uppercase();
    let bytes = PAY_BY_SQUARE_BASE32HEX.decode(upper.as_bytes()).ok()?;
    if bytes.len() < 10 {
        return None;
    }
    if (bytes[0] >> 4) != 0 {
        return None;
    }
    let uncompressed_len = u16::from_le_bytes([bytes[2], bytes[3]]) as usize;
    if uncompressed_len < 6 || uncompressed_len > MAX_PAY_BY_SQUARE_BYTES {
        return None;
    }

    let compressed = &bytes[4..];
    let reader = lzma_rust2::LzmaReader::new(
        compressed,
        uncompressed_len as u64,
        3,
        0,
        2,
        128 * 1024,
        None,
    )
    .ok()?;
    let mut decompressed = Vec::with_capacity(uncompressed_len);
    reader
        .take((MAX_PAY_BY_SQUARE_BYTES + 1) as u64)
        .read_to_end(&mut decompressed)
        .ok()?;
    if decompressed.len() != uncompressed_len || decompressed.len() < 4 {
        return None;
    }

    let expected_crc = u32::from_le_bytes([
        decompressed[0],
        decompressed[1],
        decompressed[2],
        decompressed[3],
    ]);
    let body = &decompressed[4..];
    if crc32fast::hash(body) != expected_crc {
        return None;
    }
    let text = String::from_utf8(body.to_vec()).ok()?;
    if !text.contains('\t') {
        return None;
    }
    Some(text)
}

#[tauri::command]
pub async fn decode_qr_image(bytes: Vec<u8>) -> Result<Option<QrDecodeOutput>, String> {
    tokio::task::spawn_blocking(move || decode_qr_image_bytes(&bytes))
        .await
        .map_err(|err| format!("QR decode task failed: {err}"))?
}

#[tauri::command]
pub async fn decode_qr_luma(
    width: u32,
    height: u32,
    luma: Vec<u8>,
) -> Result<Option<QrDecodeOutput>, String> {
    tokio::task::spawn_blocking(move || decode_qr_luma_buffer(width, height, luma))
        .await
        .map_err(|err| format!("QR decode task failed: {err}"))?
}

#[tauri::command]
pub async fn decode_pay_by_square(raw: String) -> Result<Option<String>, String> {
    Ok(decode_pay_by_square_tsv(&raw))
}

#[cfg(test)]
mod tests {
    use std::io::Cursor;

    use image::{DynamicImage, GrayImage, ImageFormat, Luma};
    use rxing::qrcode::QRCodeWriter;
    use rxing::{BarcodeFormat, Writer};

    use super::*;

    fn render_qr_gray(payload: &str, size: i32) -> GrayImage {
        let writer = QRCodeWriter::default();
        let matrix = writer
            .encode(payload, &BarcodeFormat::QR_CODE, size, size)
            .expect("encode QR matrix");
        let w = matrix.getWidth();
        let h = matrix.getHeight();
        let mut img = GrayImage::from_pixel(w, h, Luma([255u8]));
        for y in 0..h {
            for x in 0..w {
                if matrix.get(x, y) {
                    img.put_pixel(x, y, Luma([0u8]));
                }
            }
        }
        img
    }

    fn encode_image(gray: &GrayImage, fmt: ImageFormat) -> Vec<u8> {
        let mut out = Vec::new();
        DynamicImage::ImageLuma8(gray.clone())
            .write_to(&mut Cursor::new(&mut out), fmt)
            .expect("encode test image");
        out
    }

    #[test]
    fn decodes_dense_pay_by_square_png() {
        let payload = "000AA000DOOLIKLJ7785CEBO995CC4IA245DKBUVNACJOE0DT4TK4LA7FPDIDKCCHMBQ5QUL8VRDOT2AQ4NSS02PIM4G55VI5JN9MADTK0JJL2PQA6U7B1K8V1BK7C8G19242RKKOHU35AHRPH2H43L1QG7K5UJR5DKO72GRL3E640O2QU4G6J7Q57B98F0IAB67HMGAOH3GHGE9QH0PC8A9BS0BSOTADOHN8G41A0SEQBNB7H4HVVHI6A00";
        let png = encode_image(&render_qr_gray(payload, 360), ImageFormat::Png);
        let decoded = decode_qr_image_bytes(&png)
            .expect("decode ok")
            .expect("qr found");
        assert_eq!(decoded.text, payload);
        assert_eq!(decoded.engine, "rxing");
    }

    #[test]
    fn decodes_spayd_jpeg_and_rotated_image() {
        let payload = "SPD*1.0*ACC:CZ6508000000192000145399*AM:1250.50*CC:CZK*X-VS:20260001*MSG:Faktura%20Za%20Sluzby";
        let gray = render_qr_gray(payload, 320);
        let rotated = image::imageops::rotate90(&gray);
        let jpeg = encode_image(&rotated, ImageFormat::Jpeg);
        let decoded = decode_qr_image_bytes(&jpeg)
            .expect("decode ok")
            .expect("qr found");
        assert_eq!(decoded.text, payload);
    }

    #[test]
    fn decodes_inverted_luma_buffer() {
        let payload = "O-3C518E7A0F8446C5918E7A0F84C6C512";
        let mut gray = render_qr_gray(payload, 240);
        image::imageops::colorops::invert(&mut gray);
        let decoded = decode_qr_luma_buffer(gray.width(), gray.height(), gray.into_raw())
            .expect("decode ok")
            .expect("inverted qr found");
        assert_eq!(decoded.text, payload);
    }

    #[test]
    fn returns_none_for_blank_image() {
        let blank = GrayImage::from_pixel(120, 120, Luma([255u8]));
        let png = encode_image(&blank, ImageFormat::Png);
        let decoded = decode_qr_image_bytes(&png).expect("decode ok");
        assert!(decoded.is_none());
    }

    #[test]
    fn decodes_pay_by_square_with_lzma_rust2_and_crc32fast() {
        let payload = "000AA000DOOLIKLJ7785CEBO995CC4IA245DKBUVNACJOE0DT4TK4LA7FPDIDKCCHMBQ5QUL8VRDOT2AQ4NSS02PIM4G55VI5JN9MADTK0JJL2PQA6U7B1K8V1BK7C8G19242RKKOHU35AHRPH2H43L1QG7K5UJR5DKO72GRL3E640O2QU4G6J7Q57B98F0IAB67HMGAOH3GHGE9QH0PC8A9BS0BSOTADOHN8G41A0SEQBNB7H4HVVHI6A00";
        let tsv = decode_pay_by_square_tsv(payload).expect("pay by square tsv decoded");
        let cols: Vec<&str> = tsv.split('\t').collect();
        assert_eq!(cols[0], "INV-2026-042");
        assert_eq!(cols[3], "145.5");
        assert_eq!(cols[4], "EUR");
        assert_eq!(cols[6], "20260042");
        assert_eq!(cols[12], "SK3112000000198742637541");
        assert_eq!(cols[16], "ACME Slovakia s.r.o.");
    }
}
