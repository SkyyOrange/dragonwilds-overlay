// Reads a zip file held in memory: [{ name, data }]. Enough for ordinary archives, without another package.
const zlib = require('node:zlib');

function unzip(buffer) {
  const end = buffer.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('Not a zip file');
  const files = [];
  let at = buffer.readUInt32LE(end + 16);
  for (let left = buffer.readUInt16LE(end + 10); left > 0; left--) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error('Damaged zip file');
    const method = buffer.readUInt16LE(at + 10);
    const packed = buffer.readUInt32LE(at + 20);
    const size = buffer.readUInt32LE(at + 24);
    const nameLength = buffer.readUInt16LE(at + 28);
    const start = buffer.readUInt32LE(at + 42);
    const name = buffer.toString('utf8', at + 46, at + 46 + nameLength).replaceAll('\\', '/');
    at += 46 + nameLength + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
    if (name.endsWith('/')) continue;
    if (/^\/|^[a-z]:|(^|\/)\.\.(\/|$)/i.test(name)) throw new Error(`Unsafe name in zip file: ${name}`);
    const from = start + 30 + buffer.readUInt16LE(start + 26) + buffer.readUInt16LE(start + 28);
    const raw = buffer.subarray(from, from + packed);
    if (method !== 0 && method !== 8) throw new Error(`Can't unpack ${name}`);
    const data = method ? zlib.inflateRawSync(raw) : Buffer.from(raw);
    if (data.length !== size) throw new Error(`Damaged file in zip: ${name}`);
    files.push({ name, data });
  }
  return files;
}

module.exports = { unzip };
