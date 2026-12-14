// Read an image's width and height from its first bytes, so a cover can be
// measured without downloading the whole file. Supports PNG, GIF, JPEG, WebP.
// Uses Uint8Array/DataView only, so it works in Node and in the browser.

/** @param {Uint8Array} b the first bytes of the file  @returns {{ w: number, h: number } | null} */
export function imageSize(b) {
  if (b.length < 30) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const ascii = (from, to) => String.fromCharCode(...b.subarray(from, to));

  if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return { w: v.getUint32(16), h: v.getUint32(20) };
  if (ascii(0, 3) === 'GIF') return { w: v.getUint16(6, true), h: v.getUint16(8, true) };
  if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') {
    const kind = ascii(12, 16);
    if (kind === 'VP8 ') return { w: v.getUint16(26, true) & 0x3fff, h: v.getUint16(28, true) & 0x3fff };
    if (kind === 'VP8L') {
      const n = v.getUint32(21, true);
      return { w: (n & 0x3fff) + 1, h: ((n >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8X') {
      const u24 = i => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
      return { w: 1 + u24(24), h: 1 + u24(27) };
    }
  }
  if (b[0] === 0xff && b[1] === 0xd8) { // JPEG: walk the segments until a frame header
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker))
        return { w: v.getUint16(i + 7), h: v.getUint16(i + 5) };
      i += 2 + v.getUint16(i + 2);
    }
  }
  return null;
}

/**
 * Measure an image over the network by fetching only its first 128 KB.
 * In the browser this needs the image host to allow CORS (raw.githubusercontent.com does).
 */
export async function probeImage(url, { timeoutMs = 8000 } = {}) {
  try {
    const res = await fetch(url, {
      headers: { Range: 'bytes=0-131071' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    return imageSize(new Uint8Array(await res.arrayBuffer()));
  } catch {
    return null;
  }
}
