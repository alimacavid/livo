// Dependency-free ZIP (stored entries). Streaming avoids holding all photos in Edge memory.
const table = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let i = 0; i < 8; i++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
export function crc32(data: Uint8Array) {
  let crc = 0xffffffff;
  for (const byte of data) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}
export type ZipEntry = { name: string; data: Uint8Array };
export function zipStream(
  entries: AsyncIterable<ZipEntry> | Iterable<ZipEntry>,
) {
  async function* chunks() {
    const central: Uint8Array[] = [];
    let offset = 0, count = 0;
    for await (const entry of entries) {
      if (
        !/^[a-zA-Z0-9_./-]+$/.test(entry.name) || entry.name.includes("..") ||
        entry.name.startsWith("/")
      ) throw new Error("Invalid export filename.");
      const name = new TextEncoder().encode(entry.name),
        crc = crc32(entry.data),
        size = entry.data.length;
      if (size > 0xffffffff || offset + size > 0xffffffff || count >= 65535) {
        throw new Error("Export too large; export a smaller team.");
      }
      const local = new Uint8Array(30 + name.length),
        lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(12, 33, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, name.length, true);
      local.set(name, 30);
      const header = new Uint8Array(46 + name.length),
        cv = new DataView(header.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(14, 33, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, name.length, true);
      cv.setUint32(42, offset, true);
      header.set(name, 46);
      central.push(header);
      count++;
      yield local;
      yield entry.data;
      offset += local.length + size;
    }
    const start = offset;
    for (const header of central) {
      yield header;
      offset += header.length;
    }
    const end = new Uint8Array(22), ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(8, count, true);
    ev.setUint16(10, count, true);
    ev.setUint32(12, offset - start, true);
    ev.setUint32(16, start, true);
    yield end;
  }
  const iterator = chunks();
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next();
        if (next.done) controller.close();
        else controller.enqueue(next.value);
      } catch (error) {
        controller.error(error);
      }
    },
    async cancel() {
      await iterator.return(undefined);
    },
  });
}
