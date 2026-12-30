/* En enkel ZIP-fil uten komprimering. Nok til å pakke noen få tekstfiler, og sparer oss for en egen pakke. */

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value >>> 0;
});
export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ byte) & 255]!;
  return (crc ^ 0xffffffff) >>> 0;
}

const VERSION = 20;
/** Filnavnene er i UTF-8. */
const UTF8_FLAG = 0x0800;
/** 1. januar 1980, den tidligste datoen formatet har. */
const DATE = 0x21;

const u16 = (value: number) => [value & 255, (value >>> 8) & 255];
const u32 = (value: number) => [...u16(value & 0xffff), ...u16(value >>> 16)];

export function zip(files: readonly { name: string; text: string }[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const directory: Uint8Array[] = [];
  let offset = 0;
  for (const { name, text } of files) {
    const [path, data] = [encoder.encode(name), encoder.encode(text)];
    const shared = [
      ...u16(VERSION),
      ...u16(UTF8_FLAG),
      ...u16(0),
      ...u16(0),
      ...u16(DATE),
      ...u32(crc32(data)),
      ...u32(data.length),
      ...u32(data.length),
      ...u16(path.length),
      ...u16(0),
    ];
    const header = Uint8Array.from([0x50, 0x4b, 3, 4, ...shared, ...path]);
    directory.push(
      Uint8Array.from([
        ...[0x50, 0x4b, 1, 2],
        ...u16(VERSION),
        ...shared,
        ...u16(0),
        ...u16(0),
        ...u16(0),
        ...u32(0),
        ...u32(offset),
        ...path,
      ]),
    );
    parts.push(header, data);
    offset += header.length + data.length;
  }
  const size = directory.reduce((sum, { length }) => sum + length, 0);
  const end = Uint8Array.from([
    ...[0x50, 0x4b, 5, 6, 0, 0, 0, 0],
    ...u16(files.length),
    ...u16(files.length),
    ...u32(size),
    ...u32(offset),
    ...u16(0),
  ]);
  const all = [...parts, ...directory, end];
  const result = new Uint8Array(all.reduce((sum, { length }) => sum + length, 0));
  let at = 0;
  for (const part of all) {
    result.set(part, at);
    at += part.length;
  }
  return result;
}
