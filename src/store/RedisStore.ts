import Redis from "ioredis";
import type { RedisOptions } from "ioredis";
import type { IStore, WindowState } from "./IStore";

export class RedisStore implements IStore {
    private client: Redis;

    private static LUA_GET_SET = `
    local key = KEYS[1]
    local newState = ARGV[1]
    local ttl = tonumber(ARGV[2])

    local existing = redis.call('GET', key)
    redis.call('SET', key, newState, 'EX', ttl)

    return existing
    `;

    constructor(redisOption?: RedisOptions) {
        this.client = new Redis({
            host: "127.0.0.1",
            port: 6379,
            maxRetriesPerRequest: 3,
            enableReadyCheck: true,
            lazyConnect: true,
            ...redisOption,
        });

        // lifecycle logs
        this.client.on("connect", () => {
            console.log("[RedisStore] Connected");
        });

        this.client.on("ready", () => {
            console.log("[RedisStore] Ready");
        });

        this.client.on("error", (err) => {
            console.error("[RedisStore] Error:", err.message);
        });

        this.client.on("close", () => {
            console.warn("[RedisStore] Connection closed");
        });

        this.client.on("reconnecting", () => {
            console.log("[RedisStore] Reconnecting...");
        });
    }

    async get(key: string): Promise<WindowState | null> {
        const raw = await this.client.get(key);
        if (!raw) return null;

        try {
            return JSON.parse(raw) as WindowState;
        } catch (error) {
            console.error("[RedisStore] JSON parse error (get):", error);
            await this.client.del(key);
            return null;
        }
    }

    async set(
        key: string,
        state: WindowState,
        ttl: number
    ): Promise<WindowState | null> {
        const existing = await this.client.get(key);

        await this.client.set(key, JSON.stringify(state), "EX", ttl);

        if (!existing) return null;

        try {
            return JSON.parse(existing) as WindowState;
        } catch {
            return null;
        }
    }

    async atomicGetSet(
        key: string,
        newState: WindowState,
        ttl: number
    ): Promise<WindowState | null> {
        const res = (await this.client.eval(
            RedisStore.LUA_GET_SET,
            1,
            key,
            JSON.stringify(newState),
            String(ttl)
        )) as string | null;

        if (!res) return null;

        try {
            return JSON.parse(res) as WindowState;
        } catch (error) {
            console.error("[RedisStore] JSON parse error (atomicGetSet):", error);
            return null;
        }
    }

    async delete(key: string): Promise<void> {
        await this.client.del(key);
    }

    async close(): Promise<void> {
        await this.client.quit();
    }
}
