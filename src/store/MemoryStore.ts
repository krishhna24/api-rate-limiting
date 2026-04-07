import type { IStore, WindowState } from "./IStore";

interface MemoryEntry {
    state: WindowState;
    expiresAt: number;
}

export class MemoryStore implements IStore {
    private store: Map<string, MemoryEntry> = new Map();
    private cleanupInterval: ReturnType<typeof setInterval>;

    constructor(cleanupIntervalMs = 60_000) {
        this.cleanupInterval = setInterval(
            () => this.evictExpired(),
            cleanupIntervalMs
        );

        if (
            typeof this.cleanupInterval === "object" &&
            this.cleanupInterval !== null &&
            "unref" in this.cleanupInterval
        ) {
            this.cleanupInterval.unref();
        }
    }

    async get(key: string): Promise<WindowState | null> {
        const entry = this.store.get(key);
        if (!entry) return null;

        if (Date.now() > entry.expiresAt) {
            this.store.delete(key);
            return null;
        }

        return entry.state;
    }

    async set(
        key: string,
        state: WindowState,
        ttl: number
    ): Promise<WindowState | null> {
        const prev = this.store.get(key)?.state ?? null;

        this.store.set(key, {
            state,
            expiresAt: Date.now() + ttl * 1000,
        });

        return prev;
    }

    async delete(key: string): Promise<void> {
        this.store.delete(key);
    }

    async close(): Promise<void> {
        clearInterval(this.cleanupInterval);
    }

    private evictExpired(): void {
        const now = Date.now();

        for (const [key, entry] of this.store.entries()) {
            if (now > entry.expiresAt) {
                this.store.delete(key);
            }
        }
    }

    get size(): number {
        return this.store.size;
    }
}
