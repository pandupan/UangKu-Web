/** Mencatat lama setiap tahap untuk header `Server-Timing`. */
export class ServerTiming {
  private readonly entries: string[] = [];
  private readonly startedAt = performance.now();

  async measure<T>(name: string, run: () => Promise<T>): Promise<T> {
    const startedAt = performance.now();
    try {
      return await run();
    } finally {
      this.record(name, performance.now() - startedAt);
    }
  }

  /** Menambahkan header ke jawaban, termasuk waktu `total` sejak objek ini dibuat. */
  apply(response: Response): Response {
    this.record("total", performance.now() - this.startedAt);
    response.headers.set("Server-Timing", this.entries.join(", "));
    return response;
  }

  private record(name: string, durationMs: number): void {
    this.entries.push(`${name};dur=${durationMs.toFixed(1)}`);
  }
}
