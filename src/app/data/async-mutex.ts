/** Serializes async work per string key (per-project orchestration saves, per-branch merges). */
export class AsyncMutexMap {
  private readonly tails = new Map<string, Promise<void>>();
  /** Same async call chain may re-enter (e.g. merge recovery while a merge is in flight). */
  private readonly depth = new Map<string, number>();

  async run<T>(key: string, fn: () => Promise<T>): Promise<T> {
    const held = (this.depth.get(key) ?? 0) > 0;
    if (held) {
      const nextDepth = (this.depth.get(key) ?? 0) + 1;
      this.depth.set(key, nextDepth);
      try {
        return await fn();
      } finally {
        const after = (this.depth.get(key) ?? nextDepth) - 1;
        if (after <= 0) this.depth.delete(key);
        else this.depth.set(key, after);
      }
    }

    const prev = this.tails.get(key) ?? Promise.resolve();
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const tail = prev.then(() => gate);
    this.tails.set(key, tail);
    await prev;
    this.depth.set(key, 1);
    try {
      return await fn();
    } finally {
      this.depth.delete(key);
      release();
      if (this.tails.get(key) === tail) this.tails.delete(key);
    }
  }
}