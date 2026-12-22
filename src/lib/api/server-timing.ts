// Request-local wall time only. Never include query arguments or user identifiers.
export function serverTiming() {
  const start = performance.now();
  const entries: string[] = [];
  async function measure<T>(name: string, task: PromiseLike<T>): Promise<T> {
    const before = performance.now();
    try {
      return await task;
    } finally {
      entries.push(name + ";dur=" + (performance.now() - before).toFixed(1));
    }
  }
  function finish(response: Response) {
    entries.push("total;dur=" + (performance.now() - start).toFixed(1));
    response.headers.set("Server-Timing", entries.join(", "));
    return response;
  }
  return { measure, finish };
}
