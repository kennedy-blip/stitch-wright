import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { EngineError } from '../engine/mathx.js';
import { KDF_VERSION, decryptBytes, encryptBytes, fromBase64, toBase64 } from './crypto.js';

export const aadFor = (workspaceId, operationId) => `stitch-wright|${workspaceId}|${operationId}|kdfVersion=${KDF_VERSION}`;

export async function sealEnvelope(key, { workspaceId, operationId, saltB64, body }) {
  const packed = deflateSync(strToU8(JSON.stringify(body)));
  const { iv, data } = await encryptBytes(key, packed, aadFor(workspaceId, operationId));
  return JSON.stringify({ v: 1, kdfVersion: KDF_VERSION, workspaceId, operationId, saltB64, ivB64: toBase64(iv), ciphertextB64: toBase64(data) });
}

export async function openEnvelope(keyFor, payload, { workspaceId, operationId }) {
  try {
    const envelope = JSON.parse(payload);
    if (envelope.v !== 1 || envelope.kdfVersion !== KDF_VERSION) throw new Error('version');
    const key = await keyFor(envelope.saltB64);
    const packed = await decryptBytes(key, fromBase64(envelope.ivB64), fromBase64(envelope.ciphertextB64), aadFor(workspaceId, operationId));
    return JSON.parse(strFromU8(inflateSync(packed)));
  } catch {
    throw new EngineError('SYNC_DECRYPT', 'A synced change could not be opened. Check that every device uses the same passphrase.');
  }
}
