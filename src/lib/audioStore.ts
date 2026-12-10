// Where audio bytes live. OPFS when available (fast, large), IndexedDB otherwise.
// Writes go through a worker using createSyncAccessHandle, which every OPFS-capable
// browser (including iOS Safari) supports, unlike createWritable.
import { db } from './db';

const DIR = 'audio';

let opfsOk: Promise<boolean> | null = null;
function hasOpfs(): Promise<boolean> {
  opfsOk ??= (async () => {
    try {
      if (!navigator.storage?.getDirectory) return false;
      await navigator.storage.getDirectory();
      return true;
    } catch {
      return false;
    }
  })();
  return opfsOk;
}

async function dir(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(DIR, { create: true });
}

let worker: Worker | null = null;
let seq = 0;
const pending = new Map<number, { resolve: () => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./opfs.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<{ id: number; error?: string }>) => {
      const p = pending.get(e.data.id);
      if (!p) return;
      pending.delete(e.data.id);
      if (e.data.error) p.reject(new Error(e.data.error));
      else p.resolve();
    };
  }
  return worker;
}

export async function putAudio(name: string, blob: Blob): Promise<void> {
  if (await hasOpfs()) {
    const id = ++seq;
    await new Promise<void>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      getWorker().postMessage({ id, dir: DIR, name, blob });
    });
    return;
  }
  await db.blobs.put({ id: name, blob });
}

export async function getAudio(name: string): Promise<Blob | null> {
  if (await hasOpfs()) {
    try {
      const fh = await (await dir()).getFileHandle(name);
      return await fh.getFile();
    } catch {
      return null;
    }
  }
  return (await db.blobs.get(name))?.blob ?? null;
}

export async function deleteAudio(name: string): Promise<void> {
  if (await hasOpfs()) {
    try {
      await (await dir()).removeEntry(name);
    } catch {
      /* already gone */
    }
    return;
  }
  await db.blobs.delete(name);
}

export async function storageEstimate(): Promise<{ usage: number; quota: number; persisted: boolean }> {
  const est = (await navigator.storage?.estimate?.()) ?? {};
  const persisted = (await navigator.storage?.persisted?.()) ?? false;
  return { usage: est.usage ?? 0, quota: est.quota ?? 0, persisted };
}

export async function requestPersist(): Promise<boolean> {
  try {
    if (await navigator.storage?.persisted?.()) return true;
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}
