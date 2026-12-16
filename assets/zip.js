// Minimal ZIP reader, entirely in the browser (no library, no network).
// Supports "stored" and "deflate" entries, which is what the claude.ai export uses.

const u16 = (b, o) => b[o] | (b[o + 1] << 8);
const u32 = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

/** Returns [{ name, read: () => Promise<Uint8Array> }] for every file in the archive. */
export async function readZip(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (u32(buf, i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a ZIP file');
  const count = u16(buf, eocd + 10), cdOffset = u32(buf, eocd + 16);
  if (cdOffset === 0xffffffff) throw new Error('ZIP64 archives are not supported');
  const out = [];
  let p = cdOffset;
  for (let n = 0; n < count; n++) {
    if (u32(buf, p) !== 0x02014b50) throw new Error('corrupted ZIP directory');
    const method = u16(buf, p + 10), csize = u32(buf, p + 20), nlen = u16(buf, p + 28), xlen = u16(buf, p + 30), clen = u16(buf, p + 32), lho = u32(buf, p + 42);
    const name = new TextDecoder().decode(buf.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    const start = lho + 30 + u16(buf, lho + 26) + u16(buf, lho + 28), data = buf.subarray(start, start + csize);
    out.push({
      name,
      read: async () => {
        if (method === 0) return data;
        if (method !== 8) throw new Error('unsupported compression in ' + name);
        const ds = new DecompressionStream('deflate-raw');
        const stream = new Blob([data]).stream().pipeThrough(ds);
        return new Uint8Array(await new Response(stream).arrayBuffer());
      },
    });
  }
  return out;
}
