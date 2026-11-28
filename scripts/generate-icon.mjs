import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const assetsDir = path.join(rootDir, 'assets');

// CRC32 table for valid PNG chunk checksums
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // None filter
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function blendPixel(buf, size, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
  const idx = (y * size + x) * 4;
  const srcA = Math.min(1, a);
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * (1 - srcA)) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * (1 - srcA)) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * (1 - srcA)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function pointInTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const s1 = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  const s2 = (cx - bx) * (py - by) - (cy - by) * (px - bx);
  const s3 = (ax - cx) * (py - cy) - (ay - cy) * (px - cx);
  return (s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0);
}

// Render icon geometrically onto a high-res canvas then downsample cleanly
function renderIconRgba(targetSize) {
  const ss = 2;
  const size = targetSize * ss;
  const buf = Buffer.alloc(size * size * 4);
  const scale = size / 256;

  // Rounded dark badge background
  const pad = 12 * scale;
  const radius = 54 * scale;
  const innerMin = pad + radius;
  const innerMax = size - pad - radius;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const cx = Math.max(innerMin, Math.min(x, innerMax));
      const cy = Math.max(innerMin, Math.min(y, innerMax));
      const d = Math.hypot(x - cx, y - cy);
      if (d <= radius + 1.5) {
        const edgeAlpha = Math.max(0, Math.min(1, radius + 1 - d));
        const gradT = (x + y) / (2 * size);
        const bgR = Math.round(17 * (1 - gradT) + 7 * gradT);
        const bgG = Math.round(19 * (1 - gradT) + 8 * gradT);
        const bgB = Math.round(28 * (1 - gradT) + 13 * gradT);
        blendPixel(buf, size, x, y, bgR, bgG, bgB, edgeAlpha);

        // Subtle cyan border
        const borderDist = Math.abs(d - (radius - 2 * scale));
        if (borderDist < 2.2 * scale) {
          const bAlpha = Math.max(0, 1 - borderDist / (2.2 * scale)) * 0.35 * edgeAlpha;
          blendPixel(buf, size, x, y, 0, 255, 204, bAlpha);
        }
      }
    }
  }

  const drawSegment = (x1, y1, x2, y2, thickness, r, g, b, alpha = 1) => {
    const sx1 = x1 * scale;
    const sy1 = y1 * scale;
    const sx2 = x2 * scale;
    const sy2 = y2 * scale;
    const half = (thickness * scale) / 2;
    const minX = Math.max(0, Math.floor(Math.min(sx1, sx2) - half - 2));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(sx1, sx2) + half + 2));
    const minY = Math.max(0, Math.floor(Math.min(sy1, sy2) - half - 2));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(sy1, sy2) + half + 2));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = distToSegment(x, y, sx1, sy1, sx2, sy2);
        if (d <= half + 1.2) {
          const aa = Math.max(0, Math.min(1, half + 1 - d)) * alpha;
          blendPixel(buf, size, x, y, r, g, b, aa);
        }
      }
    }
  };

  const drawCircle = (cx, cy, rad, r, g, b, glow = true) => {
    const scx = cx * scale;
    const scy = cy * scale;
    const sr = rad * scale;
    const glowR = glow ? sr * 1.9 : sr + 1.5;
    const minX = Math.max(0, Math.floor(scx - glowR - 2));
    const maxX = Math.min(size - 1, Math.ceil(scx + glowR + 2));
    const minY = Math.max(0, Math.floor(scy - glowR - 2));
    const maxY = Math.min(size - 1, Math.ceil(scy + glowR + 2));
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const d = Math.hypot(x - scx, y - scy);
        if (d <= sr + 1.2) {
          const aa = Math.max(0, Math.min(1, sr + 1 - d));
          blendPixel(buf, size, x, y, r, g, b, aa);
        } else if (glow && d <= glowR) {
          const ga = Math.pow(1 - (d - sr) / (glowR - sr), 2) * 0.35;
          blendPixel(buf, size, x, y, r, g, b, ga);
        }
      }
    }
  };

  // Rewind orbital arc
  const arcCx = 128 * scale;
  const arcCy = 128 * scale;
  const arcR = 76 * scale;
  const arcHalf = 7 * scale;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - arcCx;
      const dy = y - arcCy;
      const dist = Math.hypot(dx, dy);
      const radialDiff = Math.abs(dist - arcR);
      if (radialDiff <= arcHalf + 1.2) {
        // Angle in [0, 2pi), 0 at right, pi/2 at bottom, -pi/2 at top
        let deg = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (deg < 0) deg += 360;
        // Draw arc from 270 deg clockwise through 0 -> 90 -> 156 deg (gap on left for arrowhead)
        if (deg >= 265 || deg <= 156) {
          const aa = Math.max(0, Math.min(1, arcHalf + 1 - radialDiff));
          const t = (x + y) / (2 * size);
          const rr = Math.round(0 * (1 - t) + 178 * t);
          const gg = Math.round(255 * (1 - t) + 0 * t);
          const bb = Math.round(204 * (1 - t) + 255 * t);
          blendPixel(buf, size, x, y, rr, gg, bb, aa);
        }
      }
    }
  }

  // Rewind arrowhead on left of ring
  const ax = 52 * scale;
  const ay = 128 * scale;
  const bx = 34 * scale;
  const by = 156 * scale;
  const cx = 68 * scale;
  const cy = 156 * scale;
  for (let y = Math.floor(ay - 2); y <= Math.ceil(by + 2); y++) {
    for (let x = Math.floor(bx - 2); x <= Math.ceil(cx + 2); x++) {
      if (pointInTriangle(x, y, ax, ay, bx, by, cx, cy)) {
        blendPixel(buf, size, x, y, 0, 255, 204, 1);
      }
    }
  }

  // Graph links and nodes
  drawSegment(92, 98, 128, 128, 8, 178, 0, 255, 0.9);
  drawSegment(128, 128, 168, 96, 8, 0, 255, 204, 0.9);
  drawSegment(128, 128, 164, 164, 8, 0, 255, 204, 0.9);

  drawCircle(92, 98, 14, 178, 0, 255, true);
  drawCircle(168, 96, 13, 0, 255, 204, true);
  drawCircle(164, 164, 13, 0, 255, 204, true);
  drawCircle(128, 128, 17, 255, 200, 50, true);

  // Box downsample ss x ss -> targetSize x targetSize
  const out = Buffer.alloc(targetSize * targetSize * 4);
  for (let y = 0; y < targetSize; y++) {
    for (let x = 0; x < targetSize; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const idx = ((y * ss + sy) * size + (x * ss + sx)) * 4;
          r += buf[idx];
          g += buf[idx + 1];
          b += buf[idx + 2];
          a += buf[idx + 3];
        }
      }
      const div = ss * ss;
      const oIdx = (y * targetSize + x) * 4;
      out[oIdx] = Math.round(r / div);
      out[oIdx + 1] = Math.round(g / div);
      out[oIdx + 2] = Math.round(b / div);
      out[oIdx + 3] = Math.round(a / div);
    }
  }
  return out;
}

function buildIco(sizes) {
  const pngs = sizes.map((sz) => ({
    size: sz,
    data: encodePng(sz, sz, renderIconRgba(sz)),
  }));

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(pngs.length, 4);

  const dirEntries = [];
  let offset = 6 + pngs.length * 16;

  for (const item of pngs) {
    const entry = Buffer.alloc(16);
    entry[0] = item.size >= 256 ? 0 : item.size;
    entry[1] = item.size >= 256 ? 0 : item.size;
    entry[2] = 0;
    entry[3] = 0;
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(item.data.length, 8);
    entry.writeUInt32LE(offset, 12);
    dirEntries.push(entry);
    offset += item.data.length;
  }

  return Buffer.concat([header, ...dirEntries, ...pngs.map((p) => p.data)]);
}

fs.mkdirSync(assetsDir, { recursive: true });
const png256 = encodePng(256, 256, renderIconRgba(256));
fs.writeFileSync(path.join(assetsDir, 'icon.png'), png256);

const ico = buildIco([256, 64, 48, 32, 16]);
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), ico);
console.log('Generated assets/icon.png and assets/icon.ico');
