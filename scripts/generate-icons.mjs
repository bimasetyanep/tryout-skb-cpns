import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

// Tabel CRC32 untuk format PNG standar
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function drawBadgePng(width, height, { maskable = false, splash = false } = {}) {
  const buf = Buffer.alloc(width * height * 4);
  const bg = splash ? [15, 23, 42] : [15, 118, 110]; // Slate gelap untuk splash, Teal untuk ikon
  const accent = [20, 184, 166];
  const white = [255, 255, 255];

  // Isi latar belakang
  for (let i = 0; i < width * height; i += 1) {
    buf[i * 4] = bg[0];
    buf[i * 4 + 1] = bg[1];
    buf[i * 4 + 2] = bg[2];
    buf[i * 4 + 3] = 255;
  }

  const cx = width / 2;
  const cy = height / 2;
  const base = Math.min(width, height);
  const scale = splash ? 0.22 : maskable ? 0.56 : 0.72;
  const radius = (base * scale) / 2;

  // Lingkaran lencana + tanda centang geometris bersih di tengah
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      if (dist <= radius) {
        const idx = (y * width + x) * 4;
        const color = splash ? accent : [13, 98, 92];
        buf[idx] = color[0];
        buf[idx + 1] = color[1];
        buf[idx + 2] = color[2];
      }

      // Gambar simbol centang putih di dalam lencana
      const nx = dx / radius;
      const ny = dy / radius;
      const leg1 = Math.abs(ny - (nx + 0.35)) < 0.14 && nx >= -0.45 && nx <= -0.05;
      const leg2 = Math.abs(ny - (-nx + 0.25)) < 0.14 && nx >= -0.08 && nx <= 0.48;
      if (leg1 || leg2) {
        const idx = (y * width + x) * 4;
        buf[idx] = white[0];
        buf[idx + 1] = white[1];
        buf[idx + 2] = white[2];
      }
    }
  }

  return encodePNG(width, height, buf);
}

const targets = [
  { name: 'icon-192.png', w: 192, h: 192, opts: {} },
  { name: 'icon-512.png', w: 512, h: 512, opts: {} },
  { name: 'icon-maskable-512.png', w: 512, h: 512, opts: { maskable: true } },
  { name: 'splash-750x1334.png', w: 750, h: 1334, opts: { splash: true } },
  { name: 'splash-1170x2532.png', w: 1170, h: 2532, opts: { splash: true } },
  { name: 'splash-1290x2796.png', w: 1290, h: 2796, opts: { splash: true } },
];

for (const t of targets) {
  const png = drawBadgePng(t.w, t.h, t.opts);
  fs.writeFileSync(path.join(outDir, t.name), png);
  console.log(`Dibuat: public/icons/${t.name} (${t.w}x${t.h})`);
}