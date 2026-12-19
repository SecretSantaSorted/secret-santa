import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';

const DOS_DATE_1980 = 0x0021; // 1980-01-01 (deterministic, valid on all unzippers)
const UNIX_FILE_MODE = (0o100644 << 16) >>> 0;

function collectFiles(root, prefix = '') {
  const entries = [];
  for (const entry of readdirSync(join(root, prefix), { withFileTypes: true })) {
    const rel = prefix ? prefix + '/' + entry.name : entry.name;
    if (entry.isSymbolicLink()) throw new Error('Refusing to archive symlink: ' + rel);
    if (entry.isDirectory()) entries.push(...collectFiles(root, rel));
    else if (entry.isFile()) entries.push({ name: rel, path: join(root, rel) });
  }
  return entries;
}

/**
 * Deterministic, cross-platform ZIP writer (no external `zip` binary needed).
 * Always writes POSIX `/` paths, UTF-8 names and 0644 file modes for Linux hosts.
 */
export function writeZipArchive(outFile, sources) {
  const files = [];
  for (const source of sources) {
    if (source.file) files.push({ name: source.name, path: source.file });
    else files.push(...collectFiles(source.dir));
  }
  files.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  if (files.length >= 0xffff) throw new Error('Too many files for standard ZIP archive.');
  const seen = new Set();
  for (const file of files) {
    if (seen.has(file.name)) throw new Error('Duplicate archive entry: ' + file.name);
    seen.add(file.name);
  }

  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const file of files) {
    if (file.name.includes('\\') || file.name.startsWith('/')) {
      throw new Error('Invalid archive entry path: ' + file.name);
    }
    const nameBytes = Buffer.from(file.name, 'utf8');
    const raw = readFileSync(file.path);
    const checksum = crc32(raw) >>> 0;
    const deflated = deflateRawSync(raw, { level: 9 });
    const useDeflate = deflated.length < raw.length;
    const body = useDeflate ? deflated : raw;
    const method = useDeflate ? 8 : 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(DOS_DATE_1980, 12);
    local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(DOS_DATE_1980, 14);
    central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(UNIX_FILE_MODE, 38);
    central.writeUInt32LE(offset, 42);

    localParts.push(local, nameBytes, body);
    centralParts.push(central, nameBytes);
    offset += local.length + nameBytes.length + body.length;
    if (offset > 0xffffffff) throw new Error('Archive exceeds 4 GiB ZIP32 limit.');
  }

  const centralSize = centralParts.reduce((sum, part) => sum + part.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  writeFileSync(outFile, Buffer.concat([...localParts, ...centralParts, eocd]));
}
