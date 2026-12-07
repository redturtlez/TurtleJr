/**
 * A minimal ZIP writer that stores files without compressing them (PNGs are already compressed). Output is
 * deterministic: every entry carries the same fixed date. File names are chosen by this app, never by the user.
 */
export interface ZipEntry {
  name: string;
  bytes: Uint8Array;
}

const TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0);
  return value >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index++) crc = (crc >>> 8) ^ TABLE[(crc ^ bytes[index]!) & 0xff]!;
  return (crc ^ 0xffffffff) >>> 0;
}

/** 1 January 1980, the earliest date the format can hold. */
const DOS_DATE = 0x21;

export function buildZip(entries: readonly ZipEntry[]): Uint8Array {
  if (!entries.length || entries.length > 0xffff) throw new Error("Unsupported number of files.");
  const encoder = new TextEncoder();
  const files = entries.map((entry) => ({ name: encoder.encode(entry.name), bytes: entry.bytes, crc: crc32(entry.bytes), offset: 0 }));
  const size = files.reduce((sum, file) => sum + 30 + 46 + 2 * file.name.length + file.bytes.length, 22);
  const out = new Uint8Array(size),
    view = new DataView(out.buffer);
  let position = 0;
  const u16 = (value: number) => {
    view.setUint16(position, value, true);
    position += 2;
  };
  const u32 = (value: number) => {
    view.setUint32(position, value, true);
    position += 4;
  };
  const raw = (bytes: Uint8Array) => {
    out.set(bytes, position);
    position += bytes.length;
  };
  /** The fields the local header and the central directory share. */
  const common = (file: (typeof files)[number]) => {
    u16(20); // version needed
    u16(0x0800); // names are UTF-8
    u16(0); // stored
    u16(0); // time
    u16(DOS_DATE);
    u32(file.crc);
    u32(file.bytes.length);
    u32(file.bytes.length);
    u16(file.name.length);
    u16(0); // extra length
  };
  for (const file of files) {
    file.offset = position;
    u32(0x04034b50);
    common(file);
    raw(file.name);
    raw(file.bytes);
  }
  const directory = position;
  for (const file of files) {
    u32(0x02014b50);
    u16(20); // version made by
    common(file);
    u16(0); // comment length
    u16(0); // disk
    u16(0); // internal attributes
    u32(0); // external attributes
    u32(file.offset);
    raw(file.name);
  }
  const directorySize = position - directory;
  u32(0x06054b50);
  u16(0);
  u16(0);
  u16(files.length);
  u16(files.length);
  u32(directorySize);
  u32(directory);
  u16(0);
  return out;
}
