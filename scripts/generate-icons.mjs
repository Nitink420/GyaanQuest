import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const scale = size / 512;
  const padScale = maskable ? 0.72 : 0.92;
  const offset = (512 * (1 - padScale)) / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const sx = x / scale;
      const sy = y / scale;

      // Default Indigo background #5146E5 -> #6855EE subtle radial
      const dx = sx - 256;
      const dy = sy - 256;
      const dist = Math.sqrt(dx * dx + dy * dy);

      let r = 81, g = 70, b = 229, a = 255;

      // Rounded rect mask for non-maskable
      if (!maskable) {
        const rad = 112;
        const cx = Math.max(rad, Math.min(512 - rad, sx));
        const cy = Math.max(rad, Math.min(512 - rad, sy));
        const cornerDist = Math.hypot(sx - cx, sy - cy);
        if (cornerDist > rad) {
          a = 0;
        }
      }

      if (a > 0) {
        // Subtle inner violet halo
        if (dist < 176 * padScale) {
          r = 104;
          g = 86;
          b = 240;
        }

        // Map into inner icon coordinates
        const ix = (sx - offset) / padScale;
        const iy = (sy - offset) / padScale;

        // Open book pages (left & right rounded rectangles)
        const inLeftPage = ix >= 132 && ix <= 248 && iy >= 164 && iy <= 340;
        const inRightPage = ix >= 264 && ix <= 380 && iy >= 164 && iy <= 340;
        const inSpine = ix >= 248 && ix <= 264 && iy >= 172 && iy <= 344;

        if (inLeftPage) {
          r = 255; g = 255; b = 255;
        } else if (inRightPage) {
          r = 250; g = 250; b = 247;
        } else if (inSpine) {
          r = 226; g = 224; b = 248;
        }

        // Golden sun / star crest at top
        const sunDist = Math.hypot(ix - 256, iy - 136);
        if (sunDist <= 38) {
          r = 255; g = 200; b = 87;
        }
      }

      buf[idx] = r;
      buf[idx + 1] = g;
      buf[idx + 2] = b;
      buf[idx + 3] = a;
    }
  }
  return encodePNG(size, size, buf);
}

const outDir = path.resolve(process.cwd(), 'public');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIcon(180, false));
fs.writeFileSync(path.join(outDir, 'pwa-192x192.png'), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, 'pwa-512x512.png'), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, 'pwa-maskable-512x512.png'), renderIcon(512, true));
console.log('Generated PWA icons in public/');
