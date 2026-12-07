// ISO/IEC 18004 QR Code Generator (Byte mode, EC Level L, Versions 1..15)
// Understøtter både korte og lange links (op til 520 bytes) inkl. Version Information for V7+.

const RS_BLOCKS_L = {
  1:  [[1, 26, 19]],
  2:  [[1, 44, 34]],
  3:  [[1, 70, 55]],
  4:  [[1, 100, 80]],
  5:  [[1, 134, 108]],
  6:  [[2, 86, 68]],
  7:  [[2, 98, 78]],
  8:  [[2, 121, 97]],
  9:  [[2, 146, 116]],
  10: [[2, 86, 68], [2, 87, 69]],
  11: [[4, 101, 81]],
  12: [[2, 116, 92], [2, 117, 93]],
  13: [[4, 133, 107]],
  14: [[3, 145, 115], [1, 146, 116]],
  15: [[5, 109, 87], [1, 110, 88]]
};

const ALIGN_POS = {
  1:  [],
  2:  [6, 18],
  3:  [6, 22],
  4:  [6, 26],
  5:  [6, 30],
  6:  [6, 34],
  7:  [6, 22, 38],
  8:  [6, 24, 42],
  9:  [6, 26, 46],
  10: [6, 28, 50],
  11: [6, 30, 54],
  12: [6, 32, 58],
  13: [6, 34, 62],
  14: [6, 26, 46, 66],
  15: [6, 26, 48, 70]
};

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i]);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  const gen = rsGenPoly(ecLen);
  const res = new Array(data.length + ecLen).fill(0);
  for (let i = 0; i < data.length; i++) res[i] = data[i];
  for (let i = 0; i < data.length; i++) {
    const coef = res[i];
    if (coef !== 0) {
      for (let j = 0; j < gen.length; j++) {
        res[i + j] ^= gfMul(gen[j], coef);
      }
    }
  }
  return res.slice(data.length);
}

function bitLen(n) {
  let l = 0;
  while (n > 0) { l++; n >>>= 1; }
  return l;
}

function getBchFormat(data) {
  let d = data << 10;
  while (bitLen(d) >= 11) {
    d ^= 0x537 << (bitLen(d) - 11);
  }
  return ((data << 10) | d) ^ 0x5412;
}

function getBchVersion(ver) {
  let d = ver << 12;
  while (bitLen(d) >= 13) {
    d ^= 0x1f25 << (bitLen(d) - 13);
  }
  return (ver << 12) | d;
}

function encodeUtf8(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(String(str || '')));
  }
  const s = unescape(encodeURIComponent(String(str || '')));
  const out = [];
  for (let i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  return out;
}

export function generateQRMatrix(text) {
  const bytes = encodeUtf8(text);
  let ver = 0;
  for (let v = 1; v <= 15; v++) {
    const totalDataCw = RS_BLOCKS_L[v].reduce((acc, b) => acc + b[0] * b[2], 0);
    const ccBits = v <= 9 ? 8 : 16;
    if (4 + ccBits + bytes.length * 8 <= totalDataCw * 8) {
      ver = v;
      break;
    }
  }
  if (!ver) ver = 15;

  const totalDataCw = RS_BLOCKS_L[ver].reduce((acc, b) => acc + b[0] * b[2], 0);
  const ccBits = ver <= 9 ? 8 : 16;

  const bits = [];
  const pushBits = (val, n) => {
    for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, ccBits);
  for (const b of bytes) pushBits(b, 8);

  const rem = totalDataCw * 8 - bits.length;
  pushBits(0, Math.min(4, Math.max(0, rem)));
  while (bits.length % 8 !== 0) bits.push(0);

  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (bits.length < totalDataCw * 8) {
    pushBits(padBytes[pi & 1], 8);
    pi++;
  }

  const dataCw = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    dataCw.push(v);
  }

  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (const [count, tc, dc] of RS_BLOCKS_L[ver]) {
    const ecLen = tc - dc;
    for (let k = 0; k < count; k++) {
      const blk = dataCw.slice(offset, offset + dc);
      offset += dc;
      dataBlocks.push(blk);
      ecBlocks.push(rsEncode(blk, ecLen));
    }
  }

  const finalCw = [];
  const maxDc = Math.max(...dataBlocks.map(b => b.length));
  for (let i = 0; i < maxDc; i++) {
    for (const b of dataBlocks) if (i < b.length) finalCw.push(b[i]);
  }
  const maxEc = Math.max(...ecBlocks.map(b => b.length));
  for (let i = 0; i < maxEc; i++) {
    for (const b of ecBlocks) if (i < b.length) finalCw.push(b[i]);
  }

  const size = ver * 4 + 17;
  const mat = Array.from({ length: size }, () => new Array(size).fill(false));
  const isFunc = Array.from({ length: size }, () => new Array(size).fill(false));

  const setFunc = (r, c, val) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      mat[r][c] = val;
      isFunc[r][c] = true;
    }
  };

  // Finder patterns + separators
  const finders = [[0, 0], [0, size - 7], [size - 7, 0]];
  for (const [fr, fc] of finders) {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = fr + r;
        const cc = fc + c;
        if (rr >= 0 && rr < size && cc >= 0 && cc < size) {
          let val = false;
          if (r >= 0 && r <= 6 && c >= 0 && c <= 6) {
            val = (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
          }
          setFunc(rr, cc, val);
        }
      }
    }
  }

  // Alignment patterns
  const pos = ALIGN_POS[ver];
  for (const r of pos) {
    for (const c of pos) {
      if (isFunc[r][c]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          setFunc(r + dr, c + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Dark module
  setFunc(size - 8, 8, true);

  // Reserve format info
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, false);
    setFunc(size - 1 - i, 8, false);
  }

  // Version info (ver >= 7)
  if (ver >= 7) {
    const vbits = getBchVersion(ver);
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((vbits >>> i) & 1);
      const r = Math.floor(i / 3);
      const c = size - 11 + (i % 3);
      setFunc(r, c, bit);
      setFunc(c, r, bit);
    }
  }

  // Place data bits
  let bitIdx = 0;
  const totalBits = finalCw.length * 8;
  let up = true;
  let col = size - 1;
  while (col > 0) {
    if (col === 6) col--;
    for (let i = 0; i < size; i++) {
      const r = up ? (size - 1 - i) : i;
      for (let dc = 0; dc >= -1; dc--) {
        const c = col + dc;
        if (!isFunc[r][c]) {
          let bit = false;
          if (bitIdx < totalBits) {
            bit = Boolean((finalCw[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1);
          }
          bitIdx++;
          mat[r][c] = bit;
        }
      }
    }
    col -= 2;
    up = !up;
  }

  // Apply mask 0: (r + c) % 2 === 0
  const maskId = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunc[r][c] && ((r + c) % 2 === 0)) {
        mat[r][c] = !mat[r][c];
      }
    }
  }

  // Write format info (EC Level L = 0b01, mask = 0)
  const fbits = getBchFormat((0b01 << 3) | maskId);
  for (let i = 0; i < 15; i++) {
    const bit = Boolean((fbits >>> i) & 1);
    if (i < 6) mat[i][8] = bit;
    else if (i < 8) mat[i + 1][8] = bit;
    else mat[size - 15 + i][8] = bit;

    if (i < 8) mat[8][size - 1 - i] = bit;
    else if (i < 9) mat[8][7] = bit;
    else mat[8][15 - i - 1] = bit;
  }

  return mat;
}

export function renderQRCodeSVG(text, pixelSize = 160) {
  const mat = generateQRMatrix(text);
  const n = mat.length;
  const quiet = 4;
  const total = n + quiet * 2;
  const paths = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (mat[r][c]) {
        paths.push(`M${c + quiet},${r + quiet}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" width="${pixelSize}" height="${pixelSize}" shape-rendering="crispEdges" role="img" aria-label="QR-kode"><rect width="${total}" height="${total}" fill="#ffffff"/><path d="${paths.join('')}" fill="#0f172a"/></svg>`;
}
