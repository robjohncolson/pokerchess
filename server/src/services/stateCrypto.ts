import crypto from 'node:crypto';
import zlib from 'node:zlib';

const TOKEN_VERSION_DEFLATE = 0x01;

function getKey(): Buffer {
  const secret =
    process.env.SESSION_SECRET ||
    process.env.DEEPSEEK_API_KEY ||
    'pokerchess-local-dev-secret';
  return crypto.createHash('sha256').update(secret).digest();
}

export function encryptState(payload: unknown): string {
  const key = getKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const rawJson = Buffer.from(JSON.stringify(payload), 'utf-8');
  const compressed = zlib.deflateRawSync(rawJson);
  const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
  const tag = cipher.getAuthTag();
  const version = Buffer.from([TOKEN_VERSION_DEFLATE]);
  return Buffer.concat([version, iv, tag, encrypted]).toString('base64url');
}

export function decryptState<T>(token: string | undefined): T | null {
  if (!token || typeof token !== 'string') return null;
  try {
    const raw = Buffer.from(token, 'base64url');
    if (raw.length < 29) return null;
    if (raw[0] !== TOKEN_VERSION_DEFLATE) return null;
    const iv = raw.subarray(1, 13);
    const tag = raw.subarray(13, 29);
    const ciphertext = raw.subarray(29);
    const decipher = crypto.createDecipheriv('aes-256-gcm', getKey(), iv);
    decipher.setAuthTag(tag);
    const compressed = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    const jsonBuf = zlib.inflateRawSync(compressed);
    return JSON.parse(jsonBuf.toString('utf-8')) as T;
  } catch {
    return null;
  }
}
