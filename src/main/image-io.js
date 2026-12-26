'use strict';

// Image import/export helpers for FotoS. The renderer draws with the browser
// canvas, while the main process uses sharp/libvips (and a small pure-JS BMP/ICO
// writer) for formats the canvas cannot save or load on its own.

const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const CHROMIUM_FORMATS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif', 'ico', 'svg']);
const MIME_BY_EXT = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  gif: 'image/gif', bmp: 'image/bmp', avif: 'image/avif', ico: 'image/x-icon', svg: 'image/svg+xml',
};
const EXPORT_EXT = {
  png: 'png', jpeg: 'jpg', jpg: 'jpg', webp: 'webp', avif: 'avif',
  tiff: 'tif', tif: 'tif', gif: 'gif', bmp: 'bmp', ico: 'ico',
};

function clampInt(value, min, max, fallback) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function extOf(filePath) {
  return path.extname(String(filePath || '')).slice(1).toLowerCase();
}

function dataUrlFor(buffer, mime) {
  return `data:${mime};base64,${buffer.toString('base64')}`;
}

function decodeDataUrl(dataUrl) {
  const s = String(dataUrl || '');
  const i = s.indexOf(',');
  if (!s.startsWith('data:') || i < 0) throw new Error('Bad image data');
  return Buffer.from(s.slice(i + 1), 'base64');
}

/** 24-bit uncompressed BMP (bottom-up BGR rows, 4-byte padded). Input is RGB. */
function encodeBmp24(width, height, rgb) {
  const w = Math.round(width);
  const h = Math.round(height);
  if (!(w > 0 && h > 0)) throw new Error('Invalid BMP size');
  if (rgb.length < w * h * 3) throw new Error('Not enough pixel data for BMP');
  const rowSize = Math.ceil((w * 3) / 4) * 4;
  const pixelSize = rowSize * h;
  const out = Buffer.alloc(54 + pixelSize);
  out.write('BM', 0, 'ascii');
  out.writeUInt32LE(54 + pixelSize, 2);
  out.writeUInt32LE(54, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(w, 18);
  out.writeInt32LE(h, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(24, 28);
  out.writeUInt32LE(0, 30);
  out.writeUInt32LE(pixelSize, 34);
  out.writeInt32LE(2835, 38);
  out.writeInt32LE(2835, 42);
  for (let y = 0; y < h; y++) {
    const srcRow = (h - 1 - y) * w * 3;
    const dstRow = 54 + y * rowSize;
    for (let x = 0; x < w; x++) {
      const s = srcRow + x * 3;
      const d = dstRow + x * 3;
      out[d] = rgb[s + 2];
      out[d + 1] = rgb[s + 1];
      out[d + 2] = rgb[s];
    }
  }
  return out;
}

/** Single-image ICO file whose payload is a PNG (supported since Windows Vista). */
function encodeIco(pngBuffer, width, height) {
  const w = Math.max(1, Math.min(256, Math.round(width)));
  const h = Math.max(1, Math.min(256, Math.round(height)));
  const header = Buffer.alloc(22);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  header.writeUInt8(w >= 256 ? 0 : w, 6);
  header.writeUInt8(h >= 256 ? 0 : h, 7);
  header.writeUInt8(0, 8);
  header.writeUInt8(0, 9);
  header.writeUInt16LE(1, 10);
  header.writeUInt16LE(32, 12);
  header.writeUInt32LE(pngBuffer.length, 14);
  header.writeUInt32LE(22, 18);
  return Buffer.concat([header, pngBuffer]);
}

function parseBmpHeader(buf) {
  if (buf.length < 54 || buf[0] !== 0x42 || buf[1] !== 0x4d) throw new Error('Not a BMP file');
  return {
    offset: buf.readUInt32LE(10),
    width: buf.readInt32LE(18),
    height: Math.abs(buf.readInt32LE(22)),
    bpp: buf.readUInt16LE(28),
  };
}

async function convertHeic(buffer) {
  // sharp can decode some HEIF/AVIF files; fall back to the WASM libheif decoder for HEIC.
  try {
    const png = await sharp(buffer, { failOn: 'none' }).rotate().png().toBuffer();
    return { buffer: png, mime: 'image/png' };
  } catch (_) {
    const convert = require('heic-convert');
    const jpg = await convert({ buffer, format: 'JPEG', quality: 0.92 });
    return { buffer: Buffer.from(jpg), mime: 'image/jpeg' };
  }
}

async function readImageFile(filePath) {
  const buf = await fs.promises.readFile(filePath);
  const name = path.basename(filePath);
  const ext = extOf(filePath);
  let meta = null;
  try {
    meta = await sharp(buf, { failOn: 'none' }).metadata();
  } catch (_) { /* formats only Chromium knows (e.g. ICO) */ }

  // HEIC/HEIF is never decoded by Chromium, so always convert it.
  if (ext === 'heic' || ext === 'heif' || meta?.format === 'heif' && !ext) {
    const converted = await convertHeic(buf);
    const cm = await sharp(converted.buffer).metadata();
    return {
      name, path: filePath, size: buf.length, format: ext || 'heic',
      width: cm.width, height: cm.height,
      dataUrl: dataUrlFor(converted.buffer, converted.mime),
    };
  }

  if (meta && CHROMIUM_FORMATS.has(ext) && meta.format !== 'tiff') {
    const mime = MIME_BY_EXT[ext] || 'image/png';
    const orientation = meta.orientation || 1;
    const swap = orientation >= 5 && orientation <= 8;
    return {
      name, path: filePath, size: buf.length, format: ext,
      width: swap ? meta.height : meta.width,
      height: swap ? meta.width : meta.height,
      dataUrl: dataUrlFor(buf, mime),
    };
  }

  // TIFF, PSD, JPEG 2000, camera RAW and anything else libvips can decode.
  try {
    const png = await sharp(buf, { failOn: 'none' }).rotate().png().toBuffer();
    const pm = await sharp(png).metadata();
    return {
      name, path: filePath, size: buf.length, format: meta?.format || ext || 'image',
      width: pm.width, height: pm.height,
      dataUrl: dataUrlFor(png, 'image/png'),
    };
  } catch (err) {
    if (CHROMIUM_FORMATS.has(ext)) {
      // Let the browser try anyway (for example, an SVG without intrinsic size).
      const mime = MIME_BY_EXT[ext] || 'image/png';
      return { name, path: filePath, size: buf.length, format: ext, width: 0, height: 0, dataUrl: dataUrlFor(buf, mime) };
    }
    throw new Error(`Формат .${ext || '?'} не поддерживается или файл повреждён (${err.message})`);
  }
}

async function exportImage(opts) {
  const {
    dataUrl, filePath, format = 'png', quality = 92,
    width, height, background = '#ffffff', resample = 'smooth',
  } = opts || {};
  if (!filePath) throw new Error('Не указан путь для сохранения');
  const fmt = String(format).toLowerCase() === 'jpg' ? 'jpeg' : String(format).toLowerCase();
  const q = clampInt(quality, 1, 100, 92);
  let targetW = clampInt(width, 1, 30000, 0) || null;
  let targetH = clampInt(height, 1, 30000, 0) || null;
  if (fmt === 'ico') {
    targetW = targetW ? Math.min(targetW, 256) : null;
    targetH = targetH ? Math.min(targetH, 256) : null;
  }
  const input = decodeDataUrl(dataUrl);
  let pipeline = sharp(input, { failOn: 'none' });
  if (targetW || targetH) {
    pipeline = pipeline.resize({
      width: targetW || undefined,
      height: targetH || undefined,
      fit: targetW && targetH ? 'fill' : 'inside',
      kernel: resample === 'pixelated' ? 'nearest' : 'lanczos3',
    });
  }
  const bg = /^#[0-9a-f]{6}$/i.test(background || '') ? background : '#ffffff';
  let output;
  let outW;
  let outH;

  switch (fmt) {
    case 'png': {
      const { data, info } = await pipeline.png({ compressionLevel: 9 }).toBuffer({ resolveWithObject: true });
      output = data; outW = info.width; outH = info.height;
      break;
    }
    case 'jpeg': {
      const { data, info } = await pipeline.flatten({ background: bg }).jpeg({ quality: q, mozjpeg: true }).toBuffer({ resolveWithObject: true });
      output = data; outW = info.width; outH = info.height;
      break;
    }
    case 'webp': {
      const { data, info } = await pipeline.webp({ quality: q, effort: 4 }).toBuffer({ resolveWithObject: true });
      output = data; outW = info.width; outH = info.height;
      break;
    }
    case 'avif': {
      const { data, info } = await pipeline.avif({ quality: Math.max(1, Math.min(100, q)), effort: 4 }).toBuffer({ resolveWithObject: true });
      output = data; outW = info.width; outH = info.height;
      break;
    }
    case 'tiff': {
      const { data, info } = await pipeline.tiff({ compression: 'lzw', quality: q }).toBuffer({ resolveWithObject: true });
      output = data; outW = info.width; outH = info.height;
      break;
    }
    case 'tif': {
      const { data, info } = await pipeline.tiff({ compression: 'lzw', quality: q }).toBuffer({ resolveWithObject: true });
      output = data; outW = info.width; outH = info.height;
      break;
    }
    case 'gif': {
      const { data, info } = await pipeline.gif({ effort: 7 }).toBuffer({ resolveWithObject: true });
      output = data; outW = info.width; outH = info.height;
      break;
    }
    case 'bmp': {
      const { data, info } = await pipeline.flatten({ background: bg }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      output = encodeBmp24(info.width, info.height, data); outW = info.width; outH = info.height;
      break;
    }
    case 'ico': {
      const { data, info } = await pipeline.png().toBuffer({ resolveWithObject: true });
      output = encodeIco(data, info.width, info.height); outW = info.width; outH = info.height;
      break;
    }
    default:
      throw new Error(`Формат экспорта «${format}» не поддерживается`);
  }
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  await fs.promises.writeFile(filePath, output);
  return { filePath, format: fmt, width: outW, height: outH, size: output.length };
}

module.exports = {
  CHROMIUM_FORMATS,
  EXPORT_EXT,
  encodeBmp24,
  encodeIco,
  parseBmpHeader,
  readImageFile,
  exportImage,
};
