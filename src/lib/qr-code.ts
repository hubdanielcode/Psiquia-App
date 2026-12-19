/**
 * Zero-dependency ISO/IEC 18004 QR Code Model 2 encoder (Byte mode, Error Correction Level M,
 * Versions 1..8, up to 152 UTF-8 bytes) for deterministic vector rendering inside PDF 1.4 documents.
 */

export interface QrMatrix {
  version: number;
  size: number;
  /** `modules[row][col] === true` represents a dark module. */
  modules: boolean[][];
}

interface VersionSpec {
  version: number;
  /** Total data codewords at EC Level M */
  dataCodewords: number;
  /** EC codewords per block at EC Level M */
  ecCodewordsPerBlock: number;
  /** Number of RS blocks in group 1 */
  blocksGroup1: number;
  /** Data codewords per block in group 1 */
  dataPerBlock1: number;
  /** Number of RS blocks in group 2 */
  blocksGroup2: number;
  /** Data codewords per block in group 2 */
  dataPerBlock2: number;
  /** Alignment pattern center coordinates */
  alignmentCenters: number[];
}

// ISO/IEC 18004 Table 9 — Error Correction Level M, Versions 1..8
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, dataCodewords: 16, ecCodewordsPerBlock: 10, blocksGroup1: 1, dataPerBlock1: 16, blocksGroup2: 0, dataPerBlock2: 0, alignmentCenters: [] },
  { version: 2, dataCodewords: 28, ecCodewordsPerBlock: 16, blocksGroup1: 1, dataPerBlock1: 28, blocksGroup2: 0, dataPerBlock2: 0, alignmentCenters: [6, 18] },
  { version: 3, dataCodewords: 44, ecCodewordsPerBlock: 26, blocksGroup1: 1, dataPerBlock1: 44, blocksGroup2: 0, dataPerBlock2: 0, alignmentCenters: [6, 22] },
  { version: 4, dataCodewords: 64, ecCodewordsPerBlock: 18, blocksGroup1: 2, dataPerBlock1: 32, blocksGroup2: 0, dataPerBlock2: 0, alignmentCenters: [6, 26] },
  { version: 5, dataCodewords: 86, ecCodewordsPerBlock: 24, blocksGroup1: 2, dataPerBlock1: 43, blocksGroup2: 0, dataPerBlock2: 0, alignmentCenters: [6, 30] },
  { version: 6, dataCodewords: 108, ecCodewordsPerBlock: 16, blocksGroup1: 4, dataPerBlock1: 27, blocksGroup2: 0, dataPerBlock2: 0, alignmentCenters: [6, 34] },
  { version: 7, dataCodewords: 124, ecCodewordsPerBlock: 18, blocksGroup1: 4, dataPerBlock1: 31, blocksGroup2: 0, dataPerBlock2: 0, alignmentCenters: [6, 22, 38] },
  { version: 8, dataCodewords: 154, ecCodewordsPerBlock: 22, blocksGroup1: 2, dataPerBlock1: 38, blocksGroup2: 2, dataPerBlock2: 39, alignmentCenters: [6, 24, 42] },
];

// GF(256) exp and log tables with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i += 1) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree: number): Uint8Array {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i += 1) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data: Uint8Array, ecCount: number): Uint8Array {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i += 1) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j += 1) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function bchFormatInfo(ecLevelBits: number, maskPattern: number): number {
  const data = (ecLevelBits << 3) | maskPattern;
  let rem = data << 10;
  const gen = 0x537;
  for (let i = 4; i >= 0; i -= 1) {
    if (rem & (1 << (i + 10))) {
      rem ^= gen << i;
    }
  }
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionInfo(version: number): number {
  let rem = version << 12;
  const gen = 0x1f25;
  for (let i = 5; i >= 0; i -= 1) {
    if (rem & (1 << (i + 12))) {
      rem ^= gen << i;
    }
  }
  return (version << 12) | rem;
}

function pickVersion(byteLength: number): VersionSpec {
  // Byte mode overhead: 4 bits mode + 8 bits length = 12 bits (+ 4 bits terminator => 2 bytes overhead)
  for (const spec of VERSION_SPECS) {
    if (byteLength + 2 <= spec.dataCodewords) {
      return spec;
    }
  }
  throw new Error(`QR payload too long (${byteLength} bytes; max 152 bytes).`);
}

function encodeDataCodewords(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i -= 1) {
      bits.push((val >>> i) & 1);
    }
  };

  // Mode indicator: Byte (0100)
  pushBits(0b0100, 4);
  // Character count indicator (8 bits for versions 1..9)
  pushBits(bytes.length, 8);
  for (const b of bytes) {
    pushBits(b, 8);
  }

  const totalBits = spec.dataCodewords * 8;
  const terminatorLen = Math.min(4, totalBits - bits.length);
  pushBits(0, terminatorLen);

  while (bits.length % 8 !== 0) {
    bits.push(0);
  }

  const codewords = new Uint8Array(spec.dataCodewords);
  let byteIdx = 0;
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let b = 0; b < 8; b += 1) {
      val = (val << 1) | bits[i + b];
    }
    codewords[byteIdx] = val;
    byteIdx += 1;
  }

  const padBytes = [0xec, 0x11];
  let padIdx = 0;
  while (byteIdx < spec.dataCodewords) {
    codewords[byteIdx] = padBytes[padIdx % 2];
    byteIdx += 1;
    padIdx += 1;
  }

  return codewords;
}

function interleaveBlocks(dataCodewords: Uint8Array, spec: VersionSpec): Uint8Array {
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];

  let offset = 0;
  for (let i = 0; i < spec.blocksGroup1; i += 1) {
    const block = dataCodewords.subarray(offset, offset + spec.dataPerBlock1);
    dataBlocks.push(block);
    ecBlocks.push(rsComputeEcc(block, spec.ecCodewordsPerBlock));
    offset += spec.dataPerBlock1;
  }
  for (let i = 0; i < spec.blocksGroup2; i += 1) {
    const block = dataCodewords.subarray(offset, offset + spec.dataPerBlock2);
    dataBlocks.push(block);
    ecBlocks.push(rsComputeEcc(block, spec.ecCodewordsPerBlock));
    offset += spec.dataPerBlock2;
  }

  const maxDataLen = Math.max(spec.dataPerBlock1, spec.dataPerBlock2);
  const totalLen = dataCodewords.length + (spec.blocksGroup1 + spec.blocksGroup2) * spec.ecCodewordsPerBlock;
  const out = new Uint8Array(totalLen);
  let pos = 0;

  for (let i = 0; i < maxDataLen; i += 1) {
    for (const block of dataBlocks) {
      if (i < block.length) {
        out[pos] = block[i];
        pos += 1;
      }
    }
  }
  for (let i = 0; i < spec.ecCodewordsPerBlock; i += 1) {
    for (const block of ecBlocks) {
      out[pos] = block[i];
      pos += 1;
    }
  }

  return out;
}

function applyMaskBit(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0:
      return (r + c) % 2 === 0;
    case 1:
      return r % 2 === 0;
    case 2:
      return c % 3 === 0;
    case 3:
      return (r + c) % 3 === 0;
    case 4:
      return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5:
      return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6:
      return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7:
      return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default:
      return false;
  }
}

function computePenalty(modules: boolean[][]): number {
  const n = modules.length;
  let penalty = 0;

  // Rule 1: adjacent modules in row/col of same color
  for (let r = 0; r < n; r += 1) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < n; c += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < n; c += 1) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < n; r += 1) {
      if (modules[r][c] === runColor) {
        runLen += 1;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color
  for (let r = 0; r < n - 1; r += 1) {
    for (let c = 0; c < n - 1; c += 1) {
      const color = modules[r][c];
      if (color === modules[r][c + 1] && color === modules[r + 1][c] && color === modules[r + 1][c + 1]) {
        penalty += 3;
      }
    }
  }

  return penalty;
}

/**
 * Generates an ISO/IEC 18004 QR Code matrix (EC Level M) for a UTF-8 string.
 */
export function generateQrMatrix(text: string): QrMatrix {
  const bytes = new TextEncoder().encode(text);
  const spec = pickVersion(bytes.length);
  const size = spec.version * 4 + 17;

  const dataCodewords = encodeDataCodewords(bytes, spec);
  const finalCodewords = interleaveBlocks(dataCodewords, spec);

  const modules: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));
  const isFunction: boolean[][] = Array.from({ length: size }, () => Array<boolean>(size).fill(false));

  const setFunction = (r: number, c: number, dark: boolean) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = dark;
      isFunction[r][c] = true;
    }
  };

  // Finder patterns + separators
  const drawFinder = (top: number, left: number) => {
    for (let r = -1; r <= 7; r += 1) {
      for (let c = -1; c <= 7; c += 1) {
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inOuter &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setFunction(top + r, left + c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (let i = 8; i < size - 8; i += 1) {
    setFunction(6, i, i % 2 === 0);
    setFunction(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.alignmentCenters;
  for (let i = 0; i < centers.length; i += 1) {
    for (let j = 0; j < centers.length; j += 1) {
      const cr = centers[i];
      const cc = centers[j];
      if (isFunction[cr][cc]) continue;
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const dist = Math.max(Math.abs(dr), Math.abs(dc));
          setFunction(cr + dr, cc + dc, dist === 2 || dist === 0);
        }
      }
    }
  }

  // Reserve format info areas + dark module
  for (let i = 0; i <= 8; i += 1) {
    if (i !== 6) {
      setFunction(8, i, false);
      setFunction(i, 8, false);
    }
  }
  for (let i = size - 8; i < size; i += 1) {
    setFunction(8, i, false);
    setFunction(i, 8, false);
  }
  setFunction(size - 8, 8, true);

  // Version info for Version >= 7
  if (spec.version >= 7) {
    const vBits = bchVersionInfo(spec.version);
    for (let i = 0; i < 18; i += 1) {
      const dark = Boolean((vBits >>> i) & 1);
      const a = size - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunction(a, b, dark);
      setFunction(b, a, dark);
    }
  }

  // Place data bits in upward/downward zigzag
  let bitIndex = 0;
  const totalDataBits = finalCodewords.length * 8;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert += 1) {
      const r = upward ? size - 1 - vert : vert;
      for (let j = 0; j < 2; j += 1) {
        const c = right - j;
        if (isFunction[r][c]) continue;
        let dark = false;
        if (bitIndex < totalDataBits) {
          const cw = finalCodewords[bitIndex >>> 3];
          dark = Boolean((cw >>> (7 - (bitIndex & 7))) & 1);
          bitIndex += 1;
        }
        modules[r][c] = dark;
      }
    }
  }

  const writeFormatBits = (grid: boolean[][], mask: number) => {
    // EC Level M = 00
    const fmt = bchFormatInfo(0b00, mask);
    for (let i = 0; i <= 5; i += 1) grid[8][i] = Boolean((fmt >>> (14 - i)) & 1);
    grid[8][7] = Boolean((fmt >>> 8) & 1);
    grid[8][8] = Boolean((fmt >>> 7) & 1);
    grid[7][8] = Boolean((fmt >>> 6) & 1);
    for (let i = 9; i < 15; i += 1) grid[14 - i][8] = Boolean((fmt >>> (14 - i)) & 1);

    for (let i = 0; i < 8; i += 1) grid[size - 1 - i][8] = Boolean((fmt >>> (14 - i)) & 1);
    for (let i = 8; i < 15; i += 1) grid[8][size - 15 + i] = Boolean((fmt >>> (14 - i)) & 1);
  };

  // Evaluate all 8 masks and pick the lowest penalty
  let bestMask = 0;
  let bestPenalty = Number.POSITIVE_INFINITY;
  let bestGrid = modules;

  for (let mask = 0; mask < 8; mask += 1) {
    const candidate = modules.map((row, r) =>
      row.map((val, c) => (isFunction[r][c] ? val : applyMaskBit(mask, r, c) ? !val : val)),
    );
    writeFormatBits(candidate, mask);
    const penalty = computePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
      bestGrid = candidate;
    }
  }

  // Ensure format bits are set for bestMask
  writeFormatBits(bestGrid, bestMask);

  return {
    version: spec.version,
    size,
    modules: bestGrid,
  };
}

/**
 * Renders a QR code matrix into crisp PDF 1.4 vector rectangle operators (`x y w h re f`).
 * Includes a 2-module quiet zone inside the requested `boxSizePt` square.
 *
 * @param text - Payload URL/string to encode.
 * @param xPt - Bottom-left X coordinate in PDF points.
 * @param yPt - Bottom-left Y coordinate in PDF points.
 * @param boxSizePt - Total square width/height in PDF points (including quiet zone).
 */
export function buildQrCodePdfOps(text: string, xPt: number, yPt: number, boxSizePt: number): string[] {
  const qr = generateQrMatrix(text);
  const quiet = 2;
  const totalModules = qr.size + quiet * 2;
  const cell = boxSizePt / totalModules;

  const ops: string[] = [];
  // White quiet-zone background
  ops.push("1 1 1 rg");
  ops.push(`${xPt.toFixed(2)} ${yPt.toFixed(2)} ${boxSizePt.toFixed(2)} ${boxSizePt.toFixed(2)} re f`);
  // Dark modules
  ops.push("0.06 0.11 0.23 rg");
  for (let r = 0; r < qr.size; r += 1) {
    for (let c = 0; c < qr.size; c += 1) {
      if (!qr.modules[r][c]) continue;
      const mx = xPt + (c + quiet) * cell;
      // PDF Y axis grows upward; row 0 is at the top of the QR box
      const my = yPt + (totalModules - 1 - (r + quiet)) * cell;
      ops.push(`${mx.toFixed(2)} ${my.toFixed(2)} ${(cell + 0.04).toFixed(2)} ${(cell + 0.04).toFixed(2)} re f`);
    }
  }
  return ops;
}
