// Download queue: fetches results from a source and hands the files to the importer.
// Dependencies are injected so this runs (and is tested) without a browser.
import type { DownloadedFile, OnlineResult, OnlineSource } from './source';

export type DownloadStatus = 'queued' | 'downloading' | 'importing' | 'done' | 'duplicate' | 'failed' | 'canceled';

export interface DownloadItem {
  key: string;
  sourceId: string;
  result: OnlineResult;
  status: DownloadStatus;
  progress: number; // 0..1
  error?: string;
  /** Bumped on every (re)queue so stale attempts can't overwrite newer state. */
  attempt: number;
}

export type ImportOutcome = 'added' | 'duplicate';

export interface DownloadDeps {
  getSource: (id: string) => OnlineSource | undefined;
  importDownloaded: (file: DownloadedFile, result: OnlineResult) => Promise<ImportOutcome>;
  concurrency?: number;
}

const ACTIVE: DownloadStatus[] = ['queued', 'downloading', 'importing'];

export function keyOf(sourceId: string, result: OnlineResult) {
  return `${sourceId}:${result.id}`;
}

export class DownloadManager {
  private items: DownloadItem[] = [];
  private controllers = new Map<string, AbortController>();
  private listeners = new Set<() => void>();
  private running = 0;
  private importChain: Promise<unknown> = Promise.resolve();

  constructor(private deps: DownloadDeps) {}

  getItems = () => this.items;
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  get(key: string): DownloadItem | undefined {
    return this.items.find((i) => i.key === key);
  }

  activeCount(): number {
    return this.items.filter((i) => ACTIVE.includes(i.status)).length;
  }

  enqueue(sourceId: string, result: OnlineResult): void {
    const key = keyOf(sourceId, result);
    const existing = this.get(key);
    if (existing && existing.status !== 'failed' && existing.status !== 'canceled') return;
    if (existing) this.patch(key, { status: 'queued', progress: 0, error: undefined, attempt: existing.attempt + 1 });
    else this.setItems([...this.items, { key, sourceId, result, status: 'queued', progress: 0, attempt: 1 }]);
    this.pump();
  }

  retry(key: string): void {
    const it = this.get(key);
    if (it) this.enqueue(it.sourceId, it.result);
  }

  cancel(key: string): void {
    const it = this.get(key);
    if (!it || !ACTIVE.includes(it.status) || it.status === 'importing') return;
    this.controllers.get(key)?.abort();
    this.patch(key, { status: 'canceled' });
  }

  clearFinished(): void {
    this.setItems(this.items.filter((i) => ACTIVE.includes(i.status)));
  }

  /** Resolves when nothing is queued or running (handy for tests). */
  idle(): Promise<void> {
    return new Promise((resolve) => {
      const check = () => {
        if (this.activeCount() === 0) {
          off();
          resolve();
        }
      };
      const off = this.subscribe(check);
      check();
    });
  }

  private pump() {
    const limit = this.deps.concurrency ?? 2;
    while (this.running < limit) {
      const next = this.items.find((i) => i.status === 'queued');
      if (!next) return;
      this.running++;
      void this.run(next.key).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private async run(key: string) {
    const it = this.get(key)!;
    const attempt = it.attempt;
    const current = () => this.get(key)?.attempt === attempt;
    const update = (p: Partial<DownloadItem>) => current() && this.patch(key, p);
    const source = this.deps.getSource(it.sourceId);
    if (!source) {
      update({ status: 'failed', error: 'Source is not available' });
      return;
    }
    const ctrl = new AbortController();
    this.controllers.set(key, ctrl);
    update({ status: 'downloading', progress: 0 });
    let file: DownloadedFile;
    try {
      file = await source.download(it.result, (p) => update({ progress: p }), ctrl.signal);
    } catch (e) {
      if (current() && this.get(key)?.status !== 'canceled') update({ status: 'failed', error: message(e) });
      return;
    } finally {
      if (this.controllers.get(key) === ctrl) this.controllers.delete(key);
    }
    if (!current() || this.get(key)?.status === 'canceled') return;
    update({ status: 'importing', progress: 1 });
    // Import one file at a time: the importer does duplicate checks against the DB.
    const job = this.importChain.then(() => this.deps.importDownloaded(file, it.result));
    this.importChain = job.catch(() => undefined);
    try {
      const outcome = await job;
      update({ status: outcome === 'added' ? 'done' : 'duplicate' });
    } catch (e) {
      update({ status: 'failed', error: message(e) });
    }
  }

  private patch(key: string, p: Partial<DownloadItem>) {
    this.setItems(this.items.map((i) => (i.key === key ? { ...i, ...p } : i)));
  }

  private setItems(items: DownloadItem[]) {
    this.items = items;
    this.listeners.forEach((f) => f());
  }
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
