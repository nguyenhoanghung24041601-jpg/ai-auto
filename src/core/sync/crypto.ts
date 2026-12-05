import CryptoJS from 'crypto-js';
import forge from 'node-forge';
import { gzip, ungzip } from 'pako';
import {
  base64ToBytes,
  bytesToBase64,
  bytesToUtf8,
  utf8ToBytes,
} from '../custom-source';

export interface RsaKeyPairPem {
  readonly publicKeyBody: string;
  readonly privateKeyPem: string;
}

export function syncMd5(text: string): string {
  return CryptoJS.MD5(text).toString(CryptoJS.enc.Hex);
}

export function deriveAuthCodeKey(authCode: string): string {
  const prefix16 = syncMd5(authCode).substring(0, 16);
  return bytesToBase64(utf8ToBytes(prefix16));
}

export function syncAesEncrypt(plainText: string, keyBase64: string): string {
  const keyWords = CryptoJS.enc.Base64.parse(keyBase64);
  const encrypted = CryptoJS.AES.encrypt(
    CryptoJS.enc.Utf8.parse(plainText),
    keyWords,
    {
      mode: CryptoJS.mode.ECB,
      padding: CryptoJS.pad.Pkcs7,
    }
  );
  return encrypted.ciphertext.toString(CryptoJS.enc.Base64);
}

export function syncAesDecrypt(cipherBase64: string, keyBase64: string): string {
  const keyWords = CryptoJS.enc.Base64.parse(keyBase64);
  const cipherParams = CryptoJS.lib.CipherParams.create({
    ciphertext: CryptoJS.enc.Base64.parse(cipherBase64),
  });
  const decrypted = CryptoJS.AES.decrypt(cipherParams, keyWords, {
    mode: CryptoJS.mode.ECB,
    padding: CryptoJS.pad.Pkcs7,
  });
  return decrypted.toString(CryptoJS.enc.Utf8);
}

export function generateSyncRsaKeyPair(bits = 2048): RsaKeyPairPem {
  const keypair = forge.pki.rsa.generateKeyPair({ bits, e: 0x10001 });
  const publicPem = forge.pki.publicKeyToPem(keypair.publicKey);
  const publicKeyBody = publicPem
    .replace(/-----BEGIN PUBLIC KEY-----/g, '')
    .replace(/-----END PUBLIC KEY-----/g, '')
    .replace(/[\r\n]/g, '')
    .trim();
  const privateKeyPem = forge.pki.privateKeyToPem(keypair.privateKey);
  return {
    publicKeyBody,
    privateKeyPem,
  };
}

export function rsaEncryptOaepWithPublicBody(
  plainText: string,
  publicKeyBody: string
): string {
  const pem = `-----BEGIN PUBLIC KEY-----\n${publicKeyBody}\n-----END PUBLIC KEY-----`;
  const publicKey = forge.pki.publicKeyFromPem(pem);
  const rawUtf8 = forge.util.encodeUtf8(plainText);
  const encrypted = publicKey.encrypt(rawUtf8, 'RSA-OAEP');
  return forge.util.encode64(encrypted);
}

export function rsaDecryptOaep(
  cipherBase64: string,
  privateKeyPem: string
): string {
  const privateKey = forge.pki.privateKeyFromPem(privateKeyPem);
  const rawCipher = forge.util.decode64(cipherBase64);
  const decrypted = privateKey.decrypt(rawCipher, 'RSA-OAEP');
  return forge.util.decodeUtf8(decrypted);
}

export function encodeSyncWireMessage(raw: string): string {
  if (raw.length > 1024) {
    const compressed = gzip(utf8ToBytes(raw));
    return `cg_${bytesToBase64(compressed)}`;
  }
  return raw;
}

export function decodeSyncWireMessage(wire: string): string {
  if (wire.startsWith('cg_')) {
    const compressed = base64ToBytes(wire.slice(3));
    return bytesToUtf8(ungzip(compressed));
  }
  return wire;
}
