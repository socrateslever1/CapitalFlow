/**
 * Short-lived, user-scoped snapshot cache. Read-only; no persistence.
 * Every mutation/realtime event invalidates the generation, so an older
 * request cannot overwrite a newer snapshot.
 */
export class WalletSnapshotCache<T> {
  private ownerId: string | null = null;
  private generation = 0;
  private cached: { value: T; expiresAt: number } | null = null;
  private pending: { generation: number; promise: Promise<T> } | null = null;

  constructor(private readonly ttlMs = 25_000) {}

  switchOwner(ownerId: string) {
    if (this.ownerId === ownerId) return;
    this.ownerId = ownerId;
    this.invalidate();
  }

  invalidate() {
    this.generation += 1;
    this.cached = null;
    this.pending = null;
  }

  peek(ownerId: string): T | null {
    if (this.ownerId !== ownerId || !this.cached || Date.now() >= this.cached.expiresAt) {
      return null;
    }
    return this.cached.value;
  }

  peekLast(ownerId: string): T | null {
    if (this.ownerId !== ownerId || !this.cached) return null;
    return this.cached.value;
  }

  prime(ownerId: string, value: T): void {
    this.switchOwner(ownerId);
    this.cached = { value, expiresAt: Date.now() + this.ttlMs };
  }

  load(ownerId: string, loader: (isCurrent: () => boolean) => Promise<T>, force = false): Promise<T> {
    this.switchOwner(ownerId);
    if (!force && this.cached && Date.now() < this.cached.expiresAt) {
      return Promise.resolve(this.cached.value);
    }
    if (this.pending?.generation === this.generation) return this.pending.promise;

    const generation = this.generation;
    const isCurrent = () => this.ownerId === ownerId && this.generation === generation;
    const promise: Promise<T> = Promise.resolve().then(() => loader(isCurrent)).then(value => {
      if (isCurrent()) {
        this.cached = { value, expiresAt: Date.now() + this.ttlMs };
        return value;
      }
      // An invalidated request must not publish its older result to a mounted
      // consumer, even when it is prevented from updating the memory cache.
      if (this.ownerId === ownerId) {
        if (this.pending?.generation === this.generation) return this.pending.promise;
        if (this.cached) return this.cached.value;
      }
      throw new Error('A atualização foi substituída por uma sincronização mais recente.');
    }).finally(() => {
      if (this.pending?.promise === promise) this.pending = null;
    });
    this.pending = { generation, promise };
    return promise;
  }
}
