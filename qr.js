'use strict';
/*
 * Tiny dependency-free QR Code encoder (ISO/IEC 18004, Model 2).
 *
 * Scope: Byte mode, single-block versions 1-2 with ECC level L/M/Q/H. That is
 * plenty for the one static code PlexCar shows on the Setup screen:
 * "https://plex.tv/link" (20 bytes → version 2-M, 25×25 modules).
 *
 * Exports: makeMatrix(text, ecl) -> number[][] (0/1, row-major)
 *          toSvg(matrix, opts)   -> SVG string
 */

/* ---------- Galois field GF(256), primitive polynomial 0x11D ---------- */

const EXP = new Array(512);
const LOG = new Array(256);
(function initTables() {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : EXP[LOG[a] + LOG[b]];
}

function rsGenerator(degree) {
  let g = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      next[j] ^= g[j];
      next[j + 1] ^= gfMul(g[j], EXP[i]);
    }
    g = next;
  }
  return g;
}

function rsRemainder(data, ecLen) {
  const gen = rsGenerator(ecLen);
  const rem = new Array(ecLen).fill(0);
  for (const b of data) {
    const factor = b ^ rem[0];
    rem.shift();
    rem.push(0);
    if (factor !== 0) for (let i = 0; i < ecLen; i++) rem[i] ^= gfMul(gen[i + 1], factor);
  }
  return rem;
}

/* ---------- Version tables (single block) ---------- */

// [dataCodewords, ecCodewords]
const VERSIONS = {
  1: { L: [19, 7], M: [16, 10], Q: [13, 13], H: [9, 17] },
  2: { L: [34, 10], M: [28, 16], Q: [22, 22], H: [16, 28] }
};
const ECL_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };
const ALIGNMENT_POSITIONS = { 1: [], 2: [6, 18] };

function makeMatrix(text, ecl) {
  ecl = ecl || 'M';
  if (!VERSIONS[1][ecl]) ecl = 'M';
  const bytes = Array.from(Buffer.from(String(text), 'utf8'));

  let version = 0;
  let dataCap = 0;
  let ecLen = 0;
  for (const v of [1, 2]) {
    const caps = VERSIONS[v][ecl];
    // 4-bit mode + 8-bit length + data, rounded up to whole codewords
    const need = Math.ceil((4 + 8 + bytes.length * 8) / 8);
    if (need <= caps[0]) { version = v; dataCap = caps[0]; ecLen = caps[1]; break; }
  }
  if (!version) throw new Error('QR text too long for single-block versions 1-2');

  /* --- bit stream --- */
  const bits = [];
  const pushBits = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  pushBits(0b0100, 4); // byte mode
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);
  const totalDataBits = dataCap * 8;
  for (let i = 0; i < 4 && bits.length < totalDataBits; i++) bits.push(0); // terminator
  while (bits.length % 8 !== 0) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    let v = 0;
    for (let j = 0; j < 8; j++) v = (v << 1) | bits[i + j];
    data.push(v);
  }
  const padBytes = [0xec, 0x11];
  let pi = 0;
  while (data.length < dataCap) data.push(padBytes[pi++ % 2]);
  const ec = rsRemainder(data, ecLen);
  const codewords = data.concat(ec);

  /* --- matrix --- */
  const size = 17 + 4 * version;
  const modules = Array.from({ length: size }, () => new Array(size).fill(0));
  const isFn = Array.from({ length: size }, () => new Array(size).fill(false));
  const setFn = (x, y, dark) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    modules[y][x] = dark ? 1 : 0;
    isFn[y][x] = true;
  };

  // Finder patterns + separators
  for (const [fx, fy] of [[0, 0], [size - 7, 0], [0, size - 7]]) {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const x = fx + dx;
        const y = fy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const inner = dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6;
        let dark = false;
        if (inner) dark = Math.max(Math.abs(dx - 3), Math.abs(dy - 3)) !== 2;
        setFn(x, y, dark);
      }
    }
  }

  // Timing patterns
  for (let i = 8; i <= size - 9; i++) {
    setFn(i, 6, i % 2 === 0);
    setFn(6, i, i % 2 === 0);
  }

  // Alignment patterns
  const apos = ALIGNMENT_POSITIONS[version];
  for (const ay of apos) {
    for (const ax of apos) {
      if (isFn[ay][ax]) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFn(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Reserve format-information areas (values are written later by drawFormat)
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      if (!isFn[8][i]) setFn(i, 8, false);
      if (!isFn[i][8]) setFn(8, i, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    if (!isFn[8][size - 1 - i]) setFn(size - 1 - i, 8, false);
    if (!isFn[size - 1 - i][8]) setFn(8, size - 1 - i, false);
  }
  setFn(8, size - 8, true); // always-dark module

  // Place data bits in the two-module-wide zigzag
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const upward = ((right + 1) & 2) === 0;
        const y = upward ? size - 1 - vert : vert;
        if (!isFn[y][x] && bitIdx < totalBits) {
          modules[y][x] = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
      }
    }
  }

  /* --- masking --- */
  const maskBit = (m, x, y) => {
    switch (m) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0;
      case 5: return ((x * y) % 2) + ((x * y) % 3) === 0;
      case 6: return (((x * y) % 2) + ((x * y) % 3)) % 2 === 0;
      case 7: return (((x + y) % 2) + ((x * y) % 3)) % 2 === 0;
      default: return false;
    }
  };
  const applyMask = (m) => {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        if (!isFn[y][x] && maskBit(m, x, y)) modules[y][x] ^= 1;
      }
    }
  };
  const drawFormat = (m) => {
    const dataBits = (ECL_FORMAT_BITS[ecl] << 3) | m;
    let rem = dataBits;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const fbits = ((dataBits << 10) | rem) ^ 0x5412;
    const bit = (i) => (fbits >>> i) & 1;
    for (let i = 0; i <= 5; i++) setFn(8, i, bit(i));
    setFn(8, 7, bit(6));
    setFn(8, 8, bit(7));
    setFn(7, 8, bit(8));
    for (let i = 9; i < 15; i++) setFn(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) setFn(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) setFn(8, size - 15 + i, bit(i));
    setFn(8, size - 8, true);
  };

  const PAT_A = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0]; // 1011101 0000
  const PAT_B = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1]; // 0000 1011101
  const hasFinderPattern = (arr) => {
    const n = arr.length;
    for (let i = 0; i + 11 <= n; i++) {
      let a = true;
      let b = true;
      for (let k = 0; k < 11; k++) {
        if (arr[i + k] !== PAT_A[k]) a = false;
        if (arr[i + k] !== PAT_B[k]) b = false;
        if (!a && !b) break;
      }
      if (a || b) return true;
    }
    return false;
  };
  const penalty = () => {
    let score = 0;
    // Rule 1: runs of 5+ same-colour modules
    for (let y = 0; y < size; y++) {
      let run = 1;
      for (let x = 1; x <= size; x++) {
        if (x < size && modules[y][x] === modules[y][x - 1]) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
    }
    for (let x = 0; x < size; x++) {
      let run = 1;
      for (let y = 1; y <= size; y++) {
        if (y < size && modules[y][x] === modules[y - 1][x]) run++;
        else {
          if (run >= 5) score += 3 + (run - 5);
          run = 1;
        }
      }
    }
    // Rule 2: 2x2 blocks of the same colour
    for (let y = 0; y < size - 1; y++) {
      for (let x = 0; x < size - 1; x++) {
        const c = modules[y][x];
        if (c === modules[y][x + 1] && c === modules[y + 1][x] && c === modules[y + 1][x + 1]) score += 3;
      }
    }
    // Rule 3: finder-like patterns in rows and columns
    for (let y = 0; y < size; y++) {
      if (hasFinderPattern(modules[y])) score += 40;
    }
    for (let x = 0; x < size; x++) {
      const col = new Array(size);
      for (let y = 0; y < size; y++) col[y] = modules[y][x];
      if (hasFinderPattern(col)) score += 40;
    }
    // Rule 4: balance of dark and light modules
    let dark = 0;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) dark += modules[y][x];
    const total = size * size;
    score += Math.floor(Math.abs((dark * 100) / total - 50) / 5) * 10;
    return score;
  };

  let bestMask = 0;
  let bestScore = Infinity;
  for (let m = 0; m < 8; m++) {
    applyMask(m);
    drawFormat(m);
    const s = penalty();
    if (s < bestScore) { bestScore = s; bestMask = m; }
    applyMask(m); // undo
  }
  applyMask(bestMask);
  drawFormat(bestMask);
  return modules;
}

function toSvg(modules, opts) {
  opts = opts || {};
  const border = opts.border == null ? 4 : opts.border;
  const size = modules.length;
  const dim = size + border * 2;
  let path = '';
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      if (modules[y][x]) path += 'M' + (x + border) + ' ' + (y + border) + 'h1v1h-1z';
    }
  }
  const dark = opts.dark || '#0b0e14';
  const light = opts.light || '#ffffff';
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" width="' + dim + '" height="' + dim + '" shape-rendering="crispEdges" role="img" aria-label="QR code">' +
    '<rect width="' + dim + '" height="' + dim + '" fill="' + light + '"/>' +
    '<path d="' + path + '" fill="' + dark + '"/>' +
    '</svg>';
}

module.exports = { makeMatrix, toSvg };
