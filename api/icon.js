const zlib = require('zlib');

const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function generateTacticalIcon(size) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  const cx = size / 2;
  const cy = size / 2;
  const rOuter = size * 0.34;
  const rInner = size * 0.20;
  const stroke = Math.max(3, Math.floor(size * 0.032));
  const margin = size * 0.08;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const adx = Math.abs(dx);
      const ady = Math.abs(dy);

      // Base dark tactical gunmetal radial gradient
      const grad = Math.max(0, 1 - dist / (size * 0.72));
      let r = Math.floor(11 + grad * 16);
      let g = Math.floor(16 + grad * 22);
      let b = Math.floor(24 + grad * 30);

      // Subtle diagonal camo stripe
      if (((x + y) % Math.floor(size * 0.16)) < Math.floor(size * 0.04)) {
        r += 5; g += 7; b += 9;
      }

      // Outer tactical corner frame
      const inBorderX = x >= margin && x <= size - margin;
      const inBorderY = y >= margin && y <= size - margin;
      const nearEdgeX = Math.abs(x - margin) < stroke || Math.abs(x - (size - margin)) < stroke;
      const nearEdgeY = Math.abs(y - margin) < stroke || Math.abs(y - (size - margin)) < stroke;
      const isCorner = (adx > size * 0.22 && ady > size * 0.22);
      if (inBorderX && inBorderY && (nearEdgeX || nearEdgeY) && isCorner) {
        r = 56; g = 189; b = 248; // tactical cyan corner brackets
      }

      // Reticle ring
      const onOuterRing = Math.abs(dist - rOuter) <= stroke * 0.75;
      const gapCross = (adx < size * 0.06 || ady < size * 0.06);
      if (onOuterRing && !gapCross) {
        r = 245; g = 158; b = 11; // amber orange
      }

      // Crosshair ticks
      const onVertTick = adx <= stroke * 0.65 && ady >= rInner * 0.55 && ady <= rOuter + size * 0.07;
      const onHorzTick = ady <= stroke * 0.65 && adx >= rInner * 0.55 && adx <= rOuter + size * 0.07;
      if (onVertTick || onHorzTick) {
        r = 248; g = 250; b = 252;
      }

      // Center tactical diamond
      if (adx + ady <= size * 0.075) {
        r = 239; g = 68; b = 68; // crimson core
      } else if (adx + ady <= size * 0.105 && adx + ady >= size * 0.085) {
        r = 245; g = 158; b = 11;
      }

      raw[idx] = Math.min(255, r);
      raw[idx + 1] = Math.min(255, g);
      raw[idx + 2] = Math.min(255, b);
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(raw, { level: 6 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

module.exports = (req, res) => {
  const requested = parseInt(req.query && req.query.size, 10);
  const size = requested === 512 ? 512 : 192;
  const png = generateTacticalIcon(size);
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.status(200).send(png);
};
