/**
 * Injects or updates the JFIF APP0 DPI density header inside a JPEG buffer
 * so Photoshop, Windows Explorer, and print labs read exact DPI (e.g. 250 / 120 DPI).
 */
export function injectJpegDpi(jpegBytes: Uint8Array, dpi: number): Uint8Array {
  const safeDpi = Math.max(1, Math.min(65535, Math.round(dpi || 250)));
  if (jpegBytes.length < 4 || jpegBytes[0] !== 0xff || jpegBytes[1] !== 0xd8) {
    return jpegBytes;
  }

  // Look for existing JFIF APP0 segment (FF E0 [lenH lenL] "JFIF\0")
  if (
    jpegBytes.length >= 18 &&
    jpegBytes[2] === 0xff &&
    jpegBytes[3] === 0xe0 &&
    jpegBytes[6] === 0x4a && // 'J'
    jpegBytes[7] === 0x46 && // 'F'
    jpegBytes[8] === 0x49 && // 'I'
    jpegBytes[9] === 0x46 && // 'F'
    jpegBytes[10] === 0x00
  ) {
    const out = jpegBytes.slice();
    out[13] = 1; // Density units: dots per inch (DPI)
    out[14] = (safeDpi >> 8) & 0xff;
    out[15] = safeDpi & 0xff;
    out[16] = (safeDpi >> 8) & 0xff;
    out[17] = safeDpi & 0xff;
    return out;
  }

  // No APP0 header present -> insert a clean 18-byte JFIF APP0 right after SOI (FF D8)
  const app0 = new Uint8Array([
    0xff, 0xe0,
    0x00, 0x10, // length 16
    0x4a, 0x46, 0x49, 0x46, 0x00, // "JFIF\0"
    0x01, 0x02, // version 1.02
    0x01, // units: DPI
    (safeDpi >> 8) & 0xff,
    safeDpi & 0xff, // X density
    (safeDpi >> 8) & 0xff,
    safeDpi & 0xff, // Y density
    0x00, 0x00, // thumbnail 0x0
  ]);

  const combined = new Uint8Array(jpegBytes.length + app0.length);
  combined[0] = 0xff;
  combined[1] = 0xd8;
  combined.set(app0, 2);
  combined.set(jpegBytes.subarray(2), 2 + app0.length);
  return combined;
}

/**
 * Converts an HTMLCanvasElement to a JPEG Uint8Array with exact embedded JFIF DPI metadata.
 */
export async function canvasToJpegWithDpi(
  canvas: HTMLCanvasElement,
  dpi: number,
  quality = 0.92
): Promise<Uint8Array> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => {
        if (b) resolve(b);
        else reject(new Error('Failed to encode JPEG canvas'));
      },
      'image/jpeg',
      quality
    );
  });
  const arr = new Uint8Array(await blob.arrayBuffer());
  return injectJpegDpi(arr, dpi);
}

/**
 * Reads DPI from a JPEG JFIF APP0 header if present; returns fallback (default 300).
 */
export function readJpegDpi(jpegBytes: Uint8Array, fallback = 300): number {
  if (
    jpegBytes.length >= 18 &&
    jpegBytes[0] === 0xff &&
    jpegBytes[1] === 0xd8 &&
    jpegBytes[2] === 0xff &&
    jpegBytes[3] === 0xe0 &&
    jpegBytes[6] === 0x4a &&
    jpegBytes[7] === 0x46 &&
    jpegBytes[8] === 0x49 &&
    jpegBytes[9] === 0x46 &&
    jpegBytes[10] === 0x00
  ) {
    const units = jpegBytes[13];
    const xDensity = (jpegBytes[14] << 8) | jpegBytes[15];
    if (units === 1 && xDensity >= 36 && xDensity <= 2400) return xDensity;
    if (units === 2 && xDensity >= 14 && xDensity <= 945) {
      return Math.round(xDensity * 2.54);
    }
  }
  return fallback;
}

/**
 * Resizes an image buffer/blob proportionally to 120 DPI resolution for fast client proof PDFs.
 */
export async function resizeImageBytesToDpi(
  bytes: Uint8Array,
  sourceMime: string,
  sourceDpi: number,
  targetDpi = 120,
  quality = 0.84
): Promise<{ jpeg: Uint8Array; width: number; height: number }> {
  const safeBytes = new Uint8Array(bytes);
  const blob = new Blob([safeBytes], { type: sourceMime || 'image/jpeg' });
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Could not decode image'));
      img.src = url;
    });
    const natW = Math.max(1, img.naturalWidth);
    const natH = Math.max(1, img.naturalHeight);
    const ratio = sourceDpi > targetDpi ? targetDpi / sourceDpi : 1;
    let outW = Math.max(1, Math.round(natW * ratio));
    let outH = Math.max(1, Math.round(natH * ratio));
    // Guard extreme dimensions so proof PDF stays nimble for WhatsApp sharing
    const maxDim = 2400;
    if (Math.max(outW, outH) > maxDim) {
      const cap = maxDim / Math.max(outW, outH);
      outW = Math.max(1, Math.round(outW * cap));
      outH = Math.max(1, Math.round(outH * cap));
    }
    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, outW, outH);
    const jpeg = await canvasToJpegWithDpi(canvas, targetDpi, quality);
    canvas.width = 0;
    canvas.height = 0;
    return { jpeg, width: outW, height: outH };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function naturalSortNames(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
}
