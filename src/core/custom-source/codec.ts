import { deflate, inflate } from 'pako';
import { CustomSourceError, CustomSourceMetadata } from './types';

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const BASE64_LOOKUP = (() => {
  const table = new Int16Array(128).fill(-1);
  for (let i = 0; i < BASE64_ALPHABET.length; i += 1) {
    table[BASE64_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

export function utf8ToBytes(input: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(input);
  }
  const encoded = unescape(encodeURIComponent(input));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i += 1) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

export function bytesToUtf8(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
  let raw = '';
  for (let i = 0; i < bytes.length; i += 1) {
    raw += String.fromCharCode(bytes[i]);
  }
  return decodeURIComponent(escape(raw));
}

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < len;
    const hasB2 = i + 2 < len;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;

    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_ALPHABET[(triplet >> 18) & 0x3f];
    out += BASE64_ALPHABET[(triplet >> 12) & 0x3f];
    out += hasB1 ? BASE64_ALPHABET[(triplet >> 6) & 0x3f] : '=';
    out += hasB2 ? BASE64_ALPHABET[triplet & 0x3f] : '=';
  }
  return out;
}

export function base64ToBytes(base64: string): Uint8Array {
  const cleaned = base64.replace(/[\r\n\s]/g, '');
  if (cleaned.length === 0) {
    return new Uint8Array(0);
  }
  if (cleaned.length % 4 !== 0) {
    throw new Error('Invalid Base64 length');
  }

  let padding = 0;
  if (cleaned.endsWith('==')) padding = 2;
  else if (cleaned.endsWith('=')) padding = 1;

  const byteLen = (cleaned.length / 4) * 3 - padding;
  const out = new Uint8Array(byteLen);
  let outIdx = 0;

  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = cleaned.charCodeAt(i);
    const c1 = cleaned.charCodeAt(i + 1);
    const c2 = cleaned.charCodeAt(i + 2);
    const c3 = cleaned.charCodeAt(i + 3);

    const v0 = c0 < 128 ? BASE64_LOOKUP[c0] : -1;
    const v1 = c1 < 128 ? BASE64_LOOKUP[c1] : -1;
    const v2 = c2 === 61 ? 0 : c2 < 128 ? BASE64_LOOKUP[c2] : -1;
    const v3 = c3 === 61 ? 0 : c3 < 128 ? BASE64_LOOKUP[c3] : -1;

    if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) {
      throw new Error('Invalid Base64 character');
    }

    const triplet = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 16) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = (triplet >> 8) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = triplet & 0xff;
  }

  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

export function hexToBytes(hex: string): Uint8Array {
  const cleaned = hex.trim();
  if (cleaned.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(cleaned)) {
    throw new Error('Invalid hex string');
  }
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < cleaned.length; i += 2) {
    out[i / 2] = parseInt(cleaned.slice(i, i + 2), 16);
  }
  return out;
}

export function decodeCustomSourceScript(raw: string): string {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    throw new CustomSourceError('INVALID_SCRIPT', 'Custom source script is empty');
  }
  if (!raw.startsWith('gz_')) {
    return raw;
  }
  const payload = raw.slice(3);
  if (payload.length === 0) {
    throw new CustomSourceError(
      'INVALID_COMPRESSED_SCRIPT',
      'Compressed custom source payload is empty'
    );
  }
  try {
    const compressed = base64ToBytes(payload);
    const inflatedBytes = inflate(compressed);
    const inflated = bytesToUtf8(inflatedBytes);
    if (inflated.trim().length === 0) {
      throw new Error('Decompressed script is empty');
    }
    return inflated;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new CustomSourceError(
      'INVALID_COMPRESSED_SCRIPT',
      `Failed to decompress gz_ custom source script: ${message}`
    );
  }
}

export function encodeCustomSourceScriptGz(script: string): string {
  if (typeof script !== 'string' || script.trim().length === 0) {
    throw new CustomSourceError('INVALID_SCRIPT', 'Cannot compress empty script');
  }
  const compressed = deflate(utf8ToBytes(script));
  return `gz_${bytesToBase64(compressed)}`;
}

export function parseScriptMetadata(script: string): CustomSourceMetadata {
  const headerBlock = script.slice(0, 4096);
  const extract = (tag: string): string => {
    const match = headerBlock.match(new RegExp(`@${tag}\\s+([^\\r\\n*]+)`, 'i'));
    return match ? match[1].trim() : '';
  };

  return {
    name: extract('name') || 'Unnamed Custom Source',
    description: extract('description'),
    version: extract('version') || '1.0.0',
    author: extract('author'),
    homepage: extract('homepage'),
  };
}
