// The contract every online music source implements.
// To add a site: write one file in ./sources/ that exports an OnlineSource,
// then register it in ./sources/index.ts. Nothing else needs to change.

export interface OnlineResult {
  /** Stable id within the source (used to de-duplicate downloads). */
  id: string;
  title: string;
  artist: string;
  album?: string;
  /** Seconds, if the site shows it. */
  duration?: number;
  /** Small cover image for the result list (and used as cover if the file has none). */
  coverUrl?: string;
  /** Anything the source needs later to download this result. */
  data?: unknown;
}

export interface DownloadedFile {
  blob: Blob;
  /** File extension of the audio, e.g. "mp3". */
  ext: string;
}

export interface OnlineSource {
  id: string;
  name: string;
  search(query: string, signal: AbortSignal): Promise<OnlineResult[]>;
  /** Fetch the audio. Report progress as a 0..1 fraction when the size is known. */
  download(result: OnlineResult, onProgress: (fraction: number) => void, signal: AbortSignal): Promise<DownloadedFile>;
}
