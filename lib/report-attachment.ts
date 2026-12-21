import { inflateRawSync } from 'node:zlib';

type Report = { content: string; filename: string; disposition: 'attachment' };

// Only accept small, values-only exports. No external relationships, macros or embedded files.
function workbook(data: Buffer) {
  const end = data.length - 22;
  if (end < 0 || data.readUInt32LE(end) !== 0x06054b50 || data.readUInt32LE(0) !== 0x04034b50) return false;
  const count = data.readUInt16LE(end + 10);
  if (count > 300) return false;
  let offset = data.readUInt32LE(end + 16);
  let remaining = 12000000;
  const paths = new Set<string>();
  for (let i = 0; i < count; i++) {
    if (data.readUInt32LE(offset) !== 0x02014b50) return false;
    const method = data.readUInt16LE(offset + 10);
    const size = data.readUInt32LE(offset + 20);
    const length = data.readUInt16LE(offset + 28);
    const local = data.readUInt32LE(offset + 42);
    const path = data.subarray(offset + 46, offset + 46 + length).toString();
    offset += 46 + length + data.readUInt16LE(offset + 30) + data.readUInt16LE(offset + 32);
    if (paths.has(path) || path.includes('..') || !/^(?:\[Content_Types\]\.xml|(?:_rels|docProps|xl)\/[\w./-]*(?:\.xml|\.rels|\/)?)$/.test(path)) return false;
    if (!/(\.xml|\.rels|\/)$/.test(path) || /externalLinks|embeddings|activeX|macrosheets|connections|queryTables/i.test(path)) return false;
    paths.add(path);
    if (data.readUInt32LE(local) !== 0x04034b50 || data.readUInt16LE(local + 6) & 1 ||
        data.readUInt16LE(local + 8) !== method || ![0,8].includes(method)) return false;
    const localLen = data.readUInt16LE(local + 26);
    if (data.subarray(local + 30, local + 30 + localLen).toString() !== path) return false;
    const start = local + 30 + localLen + data.readUInt16LE(local + 28);
    if (start + size > end || remaining <= 0) return false;
    const bytes = data.subarray(start, start + size);
    const xml = method === 8 ? inflateRawSync(bytes, { maxOutputLength: remaining }) : bytes;
    remaining -= xml.length;
    if (remaining < 0 || xml.includes(0)) return false;
    const text = xml.toString('utf8');
    if (/<!DOCTYPE|<!ENTITY|macroEnabled|vbaProject|TargetMode\s*=\s*["']external|<(?:\w+:)?f[\s/>]/i.test(text)) return false;
    if (path === 'xl/workbook.xml' && !text.includes('workbook')) return false;
  }
  return paths.has('[Content_Types].xml') && paths.has('xl/workbook.xml') &&
    Array.from(paths).some(path => /^xl\/worksheets\/sheet\d+\.xml$/.test(path));
}

export function readReport(input: unknown): Report | null {
  try {
    if (!input || typeof input !== 'object') return null;
    const { format, content, consent } = input as Record<string, unknown>;
    if (consent !== true || (format !== 'xlsx' && format !== 'csv') ||
        typeof content !== 'string' || !content.length || content.length > 2666668) return null;
    const data = Buffer.from(content, 'base64');
    if (!data.length || data.length > 2000000 || data.toString('base64') !== content) return null;
    if (format === 'xlsx') {
      if (!workbook(data)) return null;
    } else {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
      if (!/[,;\t]/.test(text) || !/[\r\n]/.test(text) || /[\x00-\x08\x0B\x0C\x0E-\x1F]/.test(text) ||
          /(?:^|[;\t,\r\n])[\s"']*(?:[=@+]|-(?!\d))/.test(text) || /<\s*(?:script|html|!doctype)/i.test(text)) return null;
    }
    return { filename: 'relatorio-cliente.' + format, content, disposition: 'attachment' };
  } catch {
    return null;
  }
}
