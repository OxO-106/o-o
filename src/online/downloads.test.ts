import { describe, expect, it } from 'vitest';
import { DownloadManager, type ImportOutcome } from './downloads';
import type { OnlineResult, OnlineSource } from './source';

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const r = (id: string): OnlineResult => ({ id, title: `Song ${id}`, artist: 'A' });

function setup(opts: { fail?: string[]; dup?: string[]; concurrency?: number; manual?: boolean } = {}) {
  const started: string[] = [];
  const pending = new Map<string, ReturnType<typeof deferred<void>>>();
  const imported: string[] = [];
  const source: OnlineSource = {
    id: 's',
    name: 'S',
    search: async () => [],
    download: async (res, onProgress, signal) => {
      started.push(res.id);
      if (opts.manual) {
        const d = deferred<void>();
        pending.set(res.id, d);
        signal.addEventListener('abort', () => d.reject(new DOMException('Aborted', 'AbortError')));
        await d.promise;
      }
      onProgress(0.5);
      if (opts.fail?.includes(res.id)) throw new Error('boom');
      return { blob: new Blob(['x']), ext: 'mp3' };
    },
  };
  const m = new DownloadManager({
    getSource: (id) => (id === 's' ? source : undefined),
    importDownloaded: async (_f, res): Promise<ImportOutcome> => {
      imported.push(res.id);
      return opts.dup?.includes(res.id) ? 'duplicate' : 'added';
    },
    concurrency: opts.concurrency,
  });
  return { m, started, pending, imported };
}

const status = (m: DownloadManager) => Object.fromEntries(m.getItems().map((i) => [i.result.id, i.status]));

describe('DownloadManager', () => {
  it('downloads and imports, marking duplicates and failures', async () => {
    const { m, imported } = setup({ fail: ['2'], dup: ['3'] });
    m.enqueue('s', r('1'));
    m.enqueue('s', r('2'));
    m.enqueue('s', r('3'));
    await m.idle();
    expect(status(m)).toEqual({ 1: 'done', 2: 'failed', 3: 'duplicate' });
    expect(m.get('s:2')?.error).toBe('boom');
    expect(imported.sort()).toEqual(['1', '3']);
  });

  it('ignores enqueueing the same result twice', async () => {
    const { m, started } = setup();
    m.enqueue('s', r('1'));
    m.enqueue('s', r('1'));
    await m.idle();
    m.enqueue('s', r('1'));
    await m.idle();
    expect(started).toEqual(['1']);
    expect(m.getItems()).toHaveLength(1);
  });

  it('respects the concurrency limit', async () => {
    const { m, started, pending } = setup({ manual: true, concurrency: 2 });
    ['1', '2', '3'].forEach((id) => m.enqueue('s', r(id)));
    await Promise.resolve();
    expect(started).toEqual(['1', '2']);
    pending.get('1')!.resolve();
    await new Promise((res) => setTimeout(res, 0));
    expect(started).toEqual(['1', '2', '3']);
    pending.get('2')!.resolve();
    pending.get('3')!.resolve();
    await m.idle();
    expect(m.activeCount()).toBe(0);
  });

  it('cancels a running download and can retry it', async () => {
    const { m, pending } = setup({ manual: true });
    m.enqueue('s', r('1'));
    await Promise.resolve();
    m.cancel('s:1');
    await m.idle();
    expect(status(m)).toEqual({ 1: 'canceled' });
    m.retry('s:1');
    await Promise.resolve();
    pending.get('1')!.resolve();
    await m.idle();
    expect(status(m)).toEqual({ 1: 'done' });
  });

  it('fails cleanly for an unknown source and clears finished items', async () => {
    const { m } = setup();
    m.enqueue('nope', r('9'));
    await m.idle();
    expect(m.get('nope:9')?.status).toBe('failed');
    m.clearFinished();
    expect(m.getItems()).toEqual([]);
  });
});
