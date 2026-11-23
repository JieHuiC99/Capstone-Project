// Pure-JavaScript image helpers for the vision service (ADR-016): no native image library,
// because Smart App Control can block unsigned native code (ADR-006).
import jpeg from "jpeg-js";

export class ImageError extends Error {}

// A phone snapshot is far smaller; this caps decoder memory. 16, not 12: jpeg-js pads to whole
// 8x8 blocks, so a normal 12 MP phone photo (3000x4000) just exceeded a 12 MP limit (23 Nov).
const MAX_MEGAPIXELS = 16;
const MAX_DECODE_MB = 256;

/** True if the bytes start with a JPEG SOI marker. */
export function isJpeg(bytes) {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/** EXIF orientation (1-8) from a JPEG's APP1 segment, or 1 if absent or unreadable. */
export function exifOrientation(bytes) {
  let offset = 2;
  while (offset + 4 < bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (marker === 0xe1 && String.fromCharCode(...bytes.slice(offset + 4, offset + 8)) === "Exif") {
      const tiff = offset + 10;
      const little = bytes[tiff] === 0x49;
      const u16 = (at) => (little ? bytes[at] | (bytes[at + 1] << 8) : (bytes[at] << 8) | bytes[at + 1]);
      const u32 = (at) =>
        little
          ? (bytes[at] | (bytes[at + 1] << 8) | (bytes[at + 2] << 16) | (bytes[at + 3] << 24)) >>> 0
          : ((bytes[at] << 24) | (bytes[at + 1] << 16) | (bytes[at + 2] << 8) | bytes[at + 3]) >>> 0;
      const ifd = tiff + u32(tiff + 4);
      if (ifd + 2 > bytes.length) return 1;
      const entries = u16(ifd);
      for (let i = 0; i < entries; i++) {
        const entry = ifd + 2 + i * 12;
        if (entry + 10 > bytes.length) return 1;
        if (u16(entry) === 0x0112) {
          const value = u16(entry + 8);
          return value >= 1 && value <= 8 ? value : 1;
        }
      }
      return 1;
    }
    if (marker === 0xda) break; // start of scan: no more metadata
    offset += 2 + length;
  }
  return 1;
}

/** Rotate/flip RGB pixels so they display upright (EXIF orientations 1-8). */
export function applyOrientation(image, orientation) {
  if (orientation === 1) return image;
  const { width: w, height: h, data } = image;
  const swap = orientation >= 5;
  const outW = swap ? h : w;
  const outH = swap ? w : h;
  const out = new Uint8Array(outW * outH * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let nx;
      let ny;
      switch (orientation) {
        case 2: [nx, ny] = [w - 1 - x, y]; break;
        case 3: [nx, ny] = [w - 1 - x, h - 1 - y]; break;
        case 4: [nx, ny] = [x, h - 1 - y]; break;
        case 5: [nx, ny] = [y, x]; break;
        case 6: [nx, ny] = [h - 1 - y, x]; break;
        case 7: [nx, ny] = [h - 1 - y, w - 1 - x]; break;
        default: [nx, ny] = [y, w - 1 - x]; break; // 8
      }
      const from = (y * w + x) * 3;
      const to = (ny * outW + nx) * 3;
      out[to] = data[from];
      out[to + 1] = data[from + 1];
      out[to + 2] = data[from + 2];
    }
  }
  return { width: outW, height: outH, data: out };
}

/** Decode JPEG bytes to upright RGB {width, height, data: Uint8Array}. Throws ImageError. */
export function decodeJpeg(bytes) {
  if (!isJpeg(bytes)) throw new ImageError("expected a JPEG image");
  let decoded;
  try {
    decoded = jpeg.decode(bytes, {
      useTArray: true,
      formatAsRGBA: false,
      maxResolutionInMP: MAX_MEGAPIXELS,
      maxMemoryUsageInMB: MAX_DECODE_MB,
    });
  } catch (error) {
    throw new ImageError(`unreadable JPEG: ${error.message}`);
  }
  const image = { width: decoded.width, height: decoded.height, data: decoded.data };
  return applyOrientation(image, exifOrientation(bytes));
}

/** Bilinear resize of RGB pixels. */
export function resize(image, outW, outH) {
  const { width: w, height: h, data } = image;
  const out = new Uint8Array(outW * outH * 3);
  const sx = w / outW;
  const sy = h / outH;
  for (let y = 0; y < outH; y++) {
    const fy = Math.max(0, (y + 0.5) * sy - 0.5);
    const y0 = Math.min(h - 1, Math.floor(fy));
    const y1 = Math.min(h - 1, y0 + 1);
    const dy = fy - y0;
    for (let x = 0; x < outW; x++) {
      const fx = Math.max(0, (x + 0.5) * sx - 0.5);
      const x0 = Math.min(w - 1, Math.floor(fx));
      const x1 = Math.min(w - 1, x0 + 1);
      const dx = fx - x0;
      for (let c = 0; c < 3; c++) {
        const a = data[(y0 * w + x0) * 3 + c];
        const b = data[(y0 * w + x1) * 3 + c];
        const d = data[(y1 * w + x0) * 3 + c];
        const e = data[(y1 * w + x1) * 3 + c];
        out[(y * outW + x) * 3 + c] = Math.round(
          a * (1 - dx) * (1 - dy) + b * dx * (1 - dy) + d * (1 - dx) * dy + e * dx * dy,
        );
      }
    }
  }
  return { width: outW, height: outH, data: out };
}

/**
 * YOLOX-style letterbox: scale by r = min(size/h, size/w), place at the top-left of a
 * size x size canvas filled with 114. Returns the canvas and r (to map boxes back).
 */
export function letterbox(image, size) {
  const r = Math.min(size / image.height, size / image.width);
  const w = Math.max(1, Math.round(image.width * r));
  const h = Math.max(1, Math.round(image.height * r));
  const scaled = resize(image, w, h);
  const canvas = new Uint8Array(size * size * 3).fill(114);
  for (let y = 0; y < h; y++) {
    canvas.set(scaled.data.subarray(y * w * 3, (y + 1) * w * 3), y * size * 3);
  }
  return { image: { width: size, height: size, data: canvas }, ratio: r };
}

/** Scale so the longer side is `side` pixels (never upscales). */
export function fitLongSide(image, side) {
  const r = Math.min(1, side / Math.max(image.width, image.height));
  if (r === 1) return { image, ratio: 1 };
  const w = Math.max(1, Math.round(image.width * r));
  const h = Math.max(1, Math.round(image.height * r));
  return { image: resize(image, w, h), ratio: r };
}
