import { DocsUnavailableError } from './DocsUnavailableError.js';

export const DOCS_CACHE_MS = 60 * 60 * 1000;
export const DOCS_TIMEOUT_MS = 10_000;
/** The OpenAPI document is the largest file, a little over 1 MB. */
export const DOCS_MAX_MB = 4;

export interface DocsFetcherOptions {
  readonly fetch: typeof fetch;
  readonly now: () => number;
  readonly cacheMs?: number;
  readonly timeoutMs?: number;
  readonly maxBytes?: number;
}

/**
 * Reads public documentation files, each kept in memory for an hour, so an assistant that searches in a loop does not
 * reach the site again. Every failure is an error naming the address; an expired copy is never served instead.
 */
export class DocsFetcher {
  private readonly fetchFn: typeof fetch;
  private readonly now: () => number;
  private readonly cacheMs: number;
  private readonly timeoutMs: number;
  private readonly maxBytes: number;
  private readonly cache = new Map<string, { readonly text: string; readonly at: number }>();

  constructor(options: DocsFetcherOptions) {
    this.fetchFn = options.fetch;
    this.now = options.now;
    this.cacheMs = options.cacheMs ?? DOCS_CACHE_MS;
    this.timeoutMs = options.timeoutMs ?? DOCS_TIMEOUT_MS;
    this.maxBytes = options.maxBytes ?? DOCS_MAX_MB * 1024 * 1024;
  }

  async text(url: string): Promise<string> {
    const cached = this.cache.get(url);
    if (cached !== undefined && this.now() - cached.at < this.cacheMs) return cached.text;
    const text = await this.download(url);
    this.cache.set(url, { text, at: this.now() });
    return text;
  }

  private async download(url: string): Promise<string> {
    try {
      const response = await this.fetchFn(url, { redirect: 'error', signal: AbortSignal.timeout(this.timeoutMs) });
      if (!response.ok) throw new DocsUnavailableError(`${url} answered HTTP ${response.status}.`);
      return await this.bodyOf(url, response);
    } catch (error) {
      if (error instanceof DocsUnavailableError) throw error;
      const reason = error instanceof Error && error.name === 'TimeoutError' ? `no answer in ${this.timeoutMs / 1000} seconds` : 'cannot be reached';
      throw new DocsUnavailableError(`${url} ${reason}; try again later.`);
    }
  }

  /** Read piece by piece, so a file over the limit is dropped at the limit and never held whole. */
  private async bodyOf(url: string, response: Response): Promise<string> {
    if (response.body === null) return '';
    const pieces: Uint8Array[] = [];
    let size = 0;
    const reader = response.body.getReader();
    for (let piece = await reader.read(); !piece.done; piece = await reader.read()) {
      size += piece.value.byteLength;
      if (size > this.maxBytes) {
        await reader.cancel();
        throw new DocsUnavailableError(`${url} is larger than ${this.maxBytes} bytes.`);
      }
      pieces.push(piece.value);
    }
    return new TextDecoder().decode(Buffer.concat(pieces));
  }
}
