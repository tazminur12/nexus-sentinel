/**
 * Run async work over items with a concurrency bound.
 * Stops scheduling new work after the first rejection (in-flight may finish).
 */
export async function mapPool<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  if (items.length === 0) {
    return [];
  }

  const limit = Math.max(1, Math.min(concurrency, items.length));
  const results: R[] = Array.from({ length: items.length });
  let nextIndex = 0;
  let failure: unknown;

  async function runWorker(): Promise<void> {
    while (true) {
      if (failure !== undefined) {
        return;
      }

      const current = nextIndex;
      nextIndex += 1;

      if (current >= items.length) {
        return;
      }

      try {
        results[current] = await worker(items[current], current);
      } catch (error) {
        failure = error;
        throw error;
      }
    }
  }

  await Promise.all(Array.from({ length: limit }, () => runWorker()));

  if (failure !== undefined) {
    throw failure;
  }

  return results;
}
