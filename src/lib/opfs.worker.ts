/// <reference lib="webworker" />
// Streams a Blob into an OPFS file with a sync access handle.

interface Req {
  id: number;
  dir: string;
  name: string;
  blob: Blob;
}

type SyncHandle = {
  write(buf: Uint8Array, opts: { at: number }): number;
  truncate(size: number): void;
  flush(): void;
  close(): void;
};

self.onmessage = async (e: MessageEvent<Req>) => {
  const { id, dir, name, blob } = e.data;
  let handle: SyncHandle | null = null;
  try {
    const root = await navigator.storage.getDirectory();
    const d = await root.getDirectoryHandle(dir, { create: true });
    const fh = await d.getFileHandle(name, { create: true });
    handle = (await (fh as unknown as { createSyncAccessHandle(): Promise<SyncHandle> }).createSyncAccessHandle());
    handle.truncate(0);
    const reader = blob.stream().getReader();
    let at = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      let off = 0;
      while (off < value.byteLength) {
        const n = handle.write(value.subarray(off), { at: at + off });
        if (n <= 0) throw new Error('OPFS write failed (disk full?)');
        off += n;
      }
      at += value.byteLength;
    }
    handle.flush();
    handle.close();
    handle = null;
    self.postMessage({ id });
  } catch (err) {
    try {
      handle?.close();
    } catch {
      /* ignore */
    }
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) });
  }
};
