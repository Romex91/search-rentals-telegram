/**
 * Map over items with bounded concurrency, preserving order of results.
 * `rampMs` staggers worker starts to avoid stampeding subprocess startup
 * (concurrent `claude` launches contend on CLI locks).
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>,
  rampMs = 0,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker(slot: number): Promise<void> {
    if (rampMs > 0 && slot > 0) {
      await new Promise((r) => setTimeout(r, slot * rampMs));
    }
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      results[i] = await fn(items[i]!, i);
    }
  }
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    (_, slot) => worker(slot),
  );
  await Promise.all(workers);
  return results;
}
