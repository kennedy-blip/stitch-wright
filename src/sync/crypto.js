export const ITERATIONS = 600000;
export const KDF_VERSION = 1;

export const randomBytes = (length) => crypto.getRandomValues(new Uint8Array(length));

export function toBase64(bytes) {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 32768) binary += String.fromCharCode(...bytes.subarray(at, at + 32768));
  return btoa(binary);
}

export const fromBase64 = (text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0));

export async function deriveKey(passphrase, salt, iterations = ITERATIONS) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

const options = (iv, aad) => ({ name: 'AES-GCM', iv, ...(aad ? { additionalData: new TextEncoder().encode(aad) } : {}) });

export async function encryptBytes(key, bytes, aad) {
  const iv = randomBytes(12);
  return { iv, data: new Uint8Array(await crypto.subtle.encrypt(options(iv, aad), key, bytes)) };
}

export const decryptBytes = async (key, iv, data, aad) =>
  new Uint8Array(await crypto.subtle.decrypt(options(iv, aad), key, data));
