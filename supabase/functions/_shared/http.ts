const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** fetch with retries for network errors, 429 and 5xx. Honours short Retry-After values. */
export function withRetry(f: typeof fetch, tries = 3, baseMs = 800): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await f(input, { ...init, signal: AbortSignal.timeout(15000) });
        if (res.status !== 429 && res.status < 500) return res;
        const after = Number(res.headers.get('retry-after') ?? 0);
        if (attempt >= tries || after > 30) return res; // a long wait is left to the next run
        await sleep(after ? after * 1000 : baseMs * 2 ** (attempt - 1));
      } catch (e) {
        if (attempt >= tries) throw new Error(`Network error: ${(e as Error).name}`);
        await sleep(baseMs * 2 ** (attempt - 1));
      }
    }
  }) as typeof fetch;
}
