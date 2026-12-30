/* =====================================================================
   ChatX Standalone QR Code Generator (Zero External Dependencies)
   ISO/IEC 18004 Compliant • Byte Mode • ECC Level L • Versions 1–4
   All single-block Reed-Solomon (capacity up to 78 UTF-8 bytes)
   ===================================================================== */
(function () {
  // GF(256) with primitive polynomial 0x11d
  const EXP = new Array(512);
  const LOG = new Array(256);
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(ecLen) {
    let poly = [1];
    for (let i = 0; i < ecLen; i++) {
      const factor = [1, EXP[i]];
      const next = new Array(poly.length + factor.length - 1).fill(0);
      for (let j = 0; j < poly.length; j++) {
        for (let k = 0; k < factor.length; k++) {
          next[j + k] ^= gfMul(poly[j], factor[k]);
        }
      }
      poly = next;
    }
    return poly;
  }

  function rsComputeEC(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const msg = data.concat(new Array(ecLen).fill(0));
    for (let i = 0; i < data.length; i++) {
      const coef = msg[i];
      if (coef !== 0) {
        for (let j = 0; j < gen.length; j++) {
          msg[i + j] ^= gfMul(gen[j], coef);
        }
      }
    }
    return msg.slice(data.length);
  }

  // Single-block Level-L capacities (ISO/IEC 18004)
  const VERSIONS = [
    { ver: 1, size: 21, dataBytes: 19, ecBytes: 7, maxLen: 17, align: [] },
    { ver: 2, size: 25, dataBytes: 34, ecBytes: 10, maxLen: 32, align: [6, 18] },
    { ver: 3, size: 29, dataBytes: 55, ecBytes: 15, maxLen: 53, align: [6, 22] },
    { ver: 4, size: 33, dataBytes: 80, ecBytes: 20, maxLen: 78, align: [6, 26] }
  ];

  // Format info for Level L (01) and Mask 0 (000) -> 0x77C4
  // Precomputed ISO/IEC 18004 format strings (Level L, masks 0..7)
  const FORMAT_BITS_L = [
    0x77c4, 0x72f3, 0x7daa, 0x789d,
    0x662f, 0x6318, 0x6c41, 0x6976
  ];

  function textToBytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return Array.from(new TextEncoder().encode(str));
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      out.push(str.charCodeAt(i) & 0xff);
    }
    return out;
  }

  function encodeData(bytes, info) {
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
    };

    // Byte mode indicator = 0100
    pushBits(0b0100, 4);
    // Character count (8 bits for versions 1–9)
    pushBits(bytes.length, 8);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = info.dataBytes * 8;
    // Terminator (up to 4 zeros)
    const termLen = Math.min(4, maxBits - bits.length);
    pushBits(0, termLen);
    // Pad to byte boundary
    while (bits.length % 8 !== 0) bits.push(0);

    const codewords = [];
    for (let i = 0; i < bits.length; i += 8) {
      let val = 0;
      for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
      codewords.push(val);
    }
    const pads = [0xec, 0x11];
    let p = 0;
    while (codewords.length < info.dataBytes) {
      codewords.push(pads[p % 2]);
      p++;
    }
    const ec = rsComputeEC(codewords, info.ecBytes);
    return codewords.concat(ec);
  }

  function makeMatrix(size) {
    const m = Array.from({ length: size }, () => new Array(size).fill(null));
    const reserved = Array.from({ length: size }, () => new Array(size).fill(false));
    return { m, reserved };
  }

  function placeFinder(grid, row, col) {
    const { m, reserved } = grid;
    const size = m.length;
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        let dark = false;
        if (inOuter) {
          if (r === 0 || r === 6 || c === 0 || c === 6) dark = true;
          else if (r >= 2 && r <= 4 && c >= 2 && c <= 4) dark = true;
        }
        m[rr][cc] = dark ? 1 : 0;
        reserved[rr][cc] = true;
      }
    }
  }

  function placeAlignment(grid, row, col) {
    const { m, reserved } = grid;
    for (let r = -2; r <= 2; r++) {
      for (let c = -2; c <= 2; c++) {
        const rr = row + r;
        const cc = col + c;
        const dark = Math.max(Math.abs(r), Math.abs(c)) !== 1;
        m[rr][cc] = dark ? 1 : 0;
        reserved[rr][cc] = true;
      }
    }
  }

  function reserveFormatAreas(grid) {
    const { m, reserved } = grid;
    const size = m.length;
    for (let i = 0; i < 9; i++) {
      if (!reserved[8][i]) { reserved[8][i] = true; m[8][i] = 0; }
      if (!reserved[i][8]) { reserved[i][8] = true; m[i][8] = 0; }
    }
    for (let i = 0; i < 8; i++) {
      reserved[8][size - 1 - i] = true;
      m[8][size - 1 - i] = 0;
      reserved[size - 1 - i][8] = true;
      m[size - 1 - i][8] = 0;
    }
    // Dark module (always dark)
    m[size - 8][8] = 1;
    reserved[size - 8][8] = true;
  }

  function writeFormatBits(m, mask) {
    const size = m.length;
    const fmt = FORMAT_BITS_L[mask];
    const getBit = (i) => (fmt >>> i) & 1;

    // Around top-left finder
    const tlCoords = [
      [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
      [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
    ];
    for (let i = 0; i < 15; i++) {
      const [r, c] = tlCoords[i];
      m[r][c] = getBit(14 - i);
    }
    // Split bottom-left (bits 14..8) & top-right (bits 7..0) per ISO/IEC 18004 Fig. 25
    for (let i = 0; i < 7; i++) {
      m[size - 1 - i][8] = getBit(14 - i);
    }
    for (let i = 0; i < 8; i++) {
      m[8][size - 8 + i] = getBit(7 - i);
    }
  }

  function applyMaskFn(mask, r, c) {
    switch (mask) {
      case 0: return (r + c) % 2 === 0;
      case 1: return r % 2 === 0;
      case 2: return c % 3 === 0;
      case 3: return (r + c) % 3 === 0;
      case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
      case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
      case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
      case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
      default: return false;
    }
  }

  function generateMatrix(text) {
    const bytes = textToBytes(String(text || ''));
    const info = VERSIONS.find((v) => bytes.length <= v.maxLen);
    if (!info) {
      throw new Error('QR payload too long');
    }
    const allCodewords = encodeData(bytes, info);
    const grid = makeMatrix(info.size);
    const { m, reserved } = grid;
    const size = info.size;

    placeFinder(grid, 0, 0);
    placeFinder(grid, size - 7, 0);
    placeFinder(grid, 0, size - 7);

    // Alignment patterns
    if (info.align.length >= 2) {
      for (const r of info.align) {
        for (const c of info.align) {
          if (reserved[r][c]) continue;
          placeAlignment(grid, r, c);
        }
      }
    }

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
      const dark = i % 2 === 0 ? 1 : 0;
      if (!reserved[6][i]) { m[6][i] = dark; reserved[6][i] = true; }
      if (!reserved[i][6]) { m[i][6] = dark; reserved[i][6] = true; }
    }

    reserveFormatAreas(grid);

    // Place data bits zig-zag from bottom-right
    const dataBits = [];
    for (const cw of allCodewords) {
      for (let b = 7; b >= 0; b--) dataBits.push((cw >>> b) & 1);
    }

    let bitIdx = 0;
    let upward = true;
    for (let col = size - 1; col >= 1; col -= 2) {
      if (col === 6) col--;
      for (let i = 0; i < size; i++) {
        const r = upward ? size - 1 - i : i;
        for (let offset = 0; offset < 2; offset++) {
          const c = col - offset;
          if (reserved[r][c]) continue;
          let bit = bitIdx < dataBits.length ? dataBits[bitIdx++] : 0;
          // Use Mask 0 cleanly for crisp balanced pattern
          if (applyMaskFn(0, r, c)) bit ^= 1;
          m[r][c] = bit;
        }
      }
      upward = !upward;
    }

    writeFormatBits(m, 0);
    return m;
  }

  function renderToCanvas(canvas, text, options = {}) {
    const pixelSize = options.size || 220;
    const quiet = options.margin != null ? options.margin : 3;
    const darkColor = options.darkColor || '#0b141a';
    const lightColor = options.lightColor || '#ffffff';

    const matrix = generateMatrix(text);
    const total = matrix.length + quiet * 2;
    const scale = Math.max(2, Math.floor(pixelSize / total));
    const dim = total * scale;

    canvas.width = dim;
    canvas.height = dim;
    canvas.style.width = `${pixelSize}px`;
    canvas.style.height = `${pixelSize}px`;

    const ctx = canvas.getContext('2d');
    ctx.fillStyle = lightColor;
    ctx.fillRect(0, 0, dim, dim);

    ctx.fillStyle = darkColor;
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix.length; c++) {
        if (matrix[r][c]) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
      }
    }
    return canvas;
  }

  window.ChatX = window.ChatX || {};
  window.ChatX.QR = {
    generateMatrix,
    renderToCanvas
  };
})();
