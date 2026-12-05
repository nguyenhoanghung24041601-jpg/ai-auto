import { inflate } from 'pako';
import { base64ToBytes, bytesToUtf8 } from '../custom-source';
import { importLxData } from './lxDataImporter';
import { ImportedLibrary, ImporterError } from './types';

function isJsonStartByte(byte: number | undefined): boolean {
  return byte === 0x7b || byte === 0x5b; // '{' or '['
}

function isZlibOrGzipBytes(bytes: Uint8Array): boolean {
  if (bytes.length < 2) return false;
  const b0 = bytes[0];
  const b1 = bytes[1];
  // gzip magic: 1f 8b
  if (b0 === 0x1f && b1 === 0x8b) return true;
  // zlib header: CMF=0x78 (deflate) and (CMF*256+FLG) % 31 === 0
  if ((b0 & 0x0f) === 0x08 && ((b0 << 8) + b1) % 31 === 0) return true;
  return false;
}

function unwrapDoubleSerializedJson(parsed: unknown): unknown {
  if (typeof parsed === 'string') {
    const trimmed = parsed.trim();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      return JSON.parse(trimmed) as unknown;
    }
  }
  return parsed;
}

export function decodeLxmcBytes(bytes: Uint8Array): unknown {
  if (bytes.length === 0) {
    throw new ImporterError('Backup file is empty');
  }

  let start = 0;
  // Skip UTF-8 BOM if present
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) {
    start = 3;
  }
  while (start < bytes.length && (bytes[start] === 0x20 || bytes[start] === 0x09 || bytes[start] === 0x0a || bytes[start] === 0x0d)) {
    start += 1;
  }

  const sliced = start > 0 ? bytes.subarray(start) : bytes;

  if (isJsonStartByte(sliced[0])) {
    const text = bytesToUtf8(sliced);
    try {
      return unwrapDoubleSerializedJson(JSON.parse(text) as unknown);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new ImporterError(`Invalid JSON backup: ${msg}`);
    }
  }

  if (isZlibOrGzipBytes(sliced)) {
    try {
      const inflated = inflate(sliced);
      const text = bytesToUtf8(inflated);
      return unwrapDoubleSerializedJson(JSON.parse(text) as unknown);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new ImporterError(`Failed to decompress .lxmc backup: ${msg}`);
    }
  }

  // Fallback: check text-encoded gz_ or base64(.lxmc)
  const asText = bytesToUtf8(sliced).trim();
  return decodeLxmcText(asText);
}

export function decodeLxmcText(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) {
    throw new ImporterError('Backup content is empty');
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      return unwrapDoubleSerializedJson(JSON.parse(trimmed) as unknown);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      throw new ImporterError(`Invalid JSON backup text: ${msg}`);
    }
  }

  const payload = trimmed.startsWith('gz_') ? trimmed.slice(3) : trimmed;
  try {
    const binary = base64ToBytes(payload);
    if (isZlibOrGzipBytes(binary)) {
      const inflated = inflate(binary);
      return unwrapDoubleSerializedJson(JSON.parse(bytesToUtf8(inflated)) as unknown);
    }
    return unwrapDoubleSerializedJson(JSON.parse(bytesToUtf8(binary)) as unknown);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new ImporterError(`Unable to parse .lxmc / backup payload: ${msg}`);
  }
}

export function importFromLxmcBytes(bytes: Uint8Array): ImportedLibrary {
  const parsed = decodeLxmcBytes(bytes);
  return importLxData(parsed);
}

export function importFromLxmcText(rawText: string): ImportedLibrary {
  const parsed = decodeLxmcText(rawText);
  return importLxData(parsed);
}
