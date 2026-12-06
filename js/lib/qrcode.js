/**
 * Letvægts, 100% offline Vanilla JS QR-kode SVG-generator (ISO/IEC 18004, ECC Level L, Version 1-12).
 * Ingen npm-pakker nødvendige — virker direkte i browseren og på GitHub Pages!
 */

const CAPACITIES_L = [0, 17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367];
const EC_CODEWORDS_L = [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24];
const NUM_BLOCKS_L =   [0, 1,  1,  1,  1,  1,  2,  2,  2,  2,  4,  4,  4];
const ALIGNMENT_POS = [
  [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
  [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58]
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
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
  const gen = rsGeneratorPoly(ecLen);
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecLen - 1] = 0;
    for (let j = 0; j < ecLen; j++) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

export function renderQRCodeSVG(text, size = 190) {
  const bytes = new TextEncoder().encode(text);
  let ver = 1;
  while (ver <= 12 && CAPACITIES_L[ver] < bytes.length) ver++;
  if (ver > 12) {
    return `<div style="padding:12px;font-size:12px;color:#0f172a">URL for lang til QR (${bytes.length} tegn)</div>`;
  }

  const dim = 17 + ver * 4;
  const totalModules = (() => {
    let total = dim * dim - 3 * 64 - 2 * (dim - 16) - 1 - 31;
    const ap = ALIGNMENT_POS[ver];
    if (ap.length > 0) {
      const count = ap.length * ap.length - 3;
      total -= count * 25;
      if (ap.length > 2) total += (ap.length - 2) * 2 * 5;
    }
    if (ver >= 7) total -= 36;
    return total;
  })();

  const totalCodewords = Math.floor(totalModules / 8);
  const numBlocks = NUM_BLOCKS_L[ver];
  const ecPerBlock = EC_CODEWORDS_L[ver];
  const totalDataCodewords = totalCodewords - numBlocks * ecPerBlock;

  // Bitstream (Byte mode = 0100)
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, ver <= 9 ? 8 : 16);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = totalDataCodewords * 8;
  for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const dataWords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let j = 0; j < 8; j++) byte = (byte << 1) | bits[i + j];
    dataWords.push(byte);
  }
  const pads = [0xec, 0x11];
  let padIdx = 0;
  while (dataWords.length < totalDataCodewords) {
    dataWords.push(pads[padIdx % 2]);
    padIdx++;
  }

  // Split into blocks & compute Reed-Solomon EC
  const shortBlocks = numBlocks - (totalDataCodewords % numBlocks);
  const shortLen = Math.floor(totalDataCodewords / numBlocks);
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  for (let b = 0; b < numBlocks; b++) {
    const len = b < shortBlocks ? shortLen : shortLen + 1;
    const slice = dataWords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, ecPerBlock));
  }

  const interleaved = [];
  const maxDataLen = shortBlocks === numBlocks ? shortLen : shortLen + 1;
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < numBlocks; b++) {
      if (i < dataBlocks[b].length) interleaved.push(dataBlocks[b][i]);
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (let b = 0; b < numBlocks; b++) interleaved.push(ecBlocks[b][i]);
  }

  // Matrix setup
  const grid = Array.from({ length: dim }, () => new Uint8Array(dim));
  const isFunc = Array.from({ length: dim }, () => new Uint8Array(dim));

  const setFunc = (r, c, val) => {
    if (r >= 0 && r < dim && c >= 0 && c < dim) {
      grid[r][c] = val ? 1 : 0;
      isFunc[r][c] = 1;
    }
  };

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const dark = (dr >= 0 && dr <= 6 && (dc === 0 || dc === 6)) ||
                     (dc >= 0 && dc <= 6 && (dr === 0 || dr === 6)) ||
                     (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4);
        setFunc(r0 + dr, c0 + dc, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, dim - 7);
  drawFinder(dim - 7, 0);

  for (let i = 8; i < dim - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  const ap = ALIGNMENT_POS[ver];
  for (let i = 0; i < ap.length; i++) {
    for (let j = 0; j < ap.length; j++) {
      if ((i === 0 && j === 0) || (i === 0 && j === ap.length - 1) || (i === ap.length - 1 && j === 0)) continue;
      const cr = ap[i], cc = ap[j];
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setFunc(cr + dr, cc + dc, dark);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8][i]) setFunc(8, i, 0);
    if (!isFunc[i][8]) setFunc(i, 8, 0);
  }
  for (let i = 0; i < 8; i++) {
    if (!isFunc[8][dim - 1 - i]) setFunc(8, dim - 1 - i, 0);
    if (!isFunc[dim - 1 - i][8]) setFunc(dim - 1 - i, 8, 0);
  }
  setFunc(dim - 8, 8, 1);

  if (ver >= 7) {
    let rem = ver;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    const vBits = (ver << 12) | rem;
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >>> i) & 1;
      const a = dim - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(b, a, bit);
      setFunc(a, b, bit);
    }
  }

  // Place data bits + mask 0 ((r + c) % 2 === 0)
  let bitIdx = 0;
  const totalBits = interleaved.length * 8;
  let upward = true;
  for (let right = dim - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < dim; vert++) {
      const r = upward ? dim - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunc[r][c]) {
          let bit = 0;
          if (bitIdx < totalBits) {
            bit = (interleaved[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
            bitIdx++;
          }
          if ((r + c) % 2 === 0) bit ^= 1;
          grid[r][c] = bit;
        }
      }
    }
    upward = !upward;
  }

  // Format bits for ECC L (01) + Mask 0 (000) => data = 0b01000
  let fData = 0b01000;
  let fRem = fData;
  for (let i = 0; i < 10; i++) fRem = (fRem << 1) ^ ((fRem >>> 9) * 0x537);
  const formatBits = ((fData << 10) | fRem) ^ 0x5412;

  for (let i = 0; i <= 5; i++) grid[8][i] = (formatBits >>> i) & 1;
  grid[8][7] = (formatBits >>> 6) & 1;
  grid[8][8] = (formatBits >>> 7) & 1;
  grid[7][8] = (formatBits >>> 8) & 1;
  for (let i = 9; i < 15; i++) grid[14 - i][8] = (formatBits >>> i) & 1;

  for (let i = 0; i < 8; i++) grid[8][dim - 1 - i] = (formatBits >>> i) & 1;
  for (let i = 8; i < 15; i++) grid[dim - 15 + i][8] = (formatBits >>> i) & 1;

  const margin = 2;
  const viewDim = dim + margin * 2;
  let path = '';
  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < dim; c++) {
      if (grid[r][c]) path += `M${c + margin},${r + margin}h1v1h-1z`;
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewDim} ${viewDim}" width="${size}" height="${size}" shape-rendering="crispEdges">
    <rect width="${viewDim}" height="${viewDim}" fill="#ffffff"/>
    <path d="${path}" fill="#0f172a"/>
  </svg>`;
}
