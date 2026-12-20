import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { del, get, put } from '@vercel/blob';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCAL_MP_DIR = path.resolve(__dirname, '../../data/mp');

// In-memory store strictly for Vitest runs
const memoryStore = new Map<string, string>();

function useBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN) && !process.env.VITEST;
}

function useMemory(): boolean {
  return Boolean(process.env.VITEST);
}

function localFilePath(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._/-]/g, '_');
  return path.join(LOCAL_MP_DIR, safe);
}

export async function getDoc<T>(key: string): Promise<T | null> {
  if (useMemory()) {
    const raw = memoryStore.get(key);
    return raw ? (JSON.parse(raw) as T) : null;
  }

  if (useBlob()) {
    try {
      const result = await get(key, {
        access: 'private',
        useCache: false,
      });
      if (!result || result.statusCode !== 200 || !result.stream) {
        return null;
      }
      const text = await new Response(result.stream).text();
      return text ? (JSON.parse(text) as T) : null;
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('not found') || msg.includes('404')) {
        return null;
      }
      return null;
    }
  }

  try {
    const fp = localFilePath(key);
    if (!fs.existsSync(fp)) return null;
    const raw = fs.readFileSync(fp, 'utf-8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function putDoc<T>(key: string, data: T): Promise<void> {
  const serialized = JSON.stringify(data);

  if (useMemory()) {
    memoryStore.set(key, serialized);
    return;
  }

  if (useBlob()) {
    await put(key, serialized, {
      access: 'private',
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: 'application/json',
    });
    return;
  }

  const fp = localFilePath(key);
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  fs.writeFileSync(fp, serialized, 'utf-8');
}

export async function deleteDoc(key: string): Promise<void> {
  if (useMemory()) {
    memoryStore.delete(key);
    return;
  }

  if (useBlob()) {
    try {
      await del(key);
    } catch {
      // ignore missing blob on delete
    }
    return;
  }

  try {
    const fp = localFilePath(key);
    if (fs.existsSync(fp)) fs.unlinkSync(fp);
  } catch {
    // ignore
  }
}

export function __clearMemoryStoreForTests() {
  memoryStore.clear();
}
