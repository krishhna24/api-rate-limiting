import { describe, it, expect, beforeEach } from "bun:test";
import type { Request, Response, NextFunction } from "express";
import { createRateLimiter } from "../src/middleware/rateLimiter";
import { MemoryStore } from "../src/store/MemoryStore";
import type { IStore } from "../src/store/IStore";

function makeReq(opts: { path?: string; ip?: string; headers?: Record<string, string> } = {}): Request {
    return {
        path: opts.path ?? "/test",
        headers: opts.headers ?? {},
        socket: { remoteAddress: opts.ip ?? "1.2.3.4" },
    } as unknown as Request;
}

function makeRes() {
    const headers: Record<string, string> = {};
    const res = {
        _status: 200,
        _body: null as unknown,
        _headers: headers,
        set(h: Record<string, string>) { Object.assign(headers, h); return this; },
        status(code: number) { this._status = code; return this; },
        json(body: unknown) { this._body = body; return this; },
    };
    return res;
}

function makeNext() {
    const fn = () => { fn.called = true; };
    fn.called = false;
    return fn as unknown as NextFunction & { called: boolean };
}

describe("createRateLimiter", () => {
    let store: MemoryStore;

    beforeEach(() => {
        store = new MemoryStore(60_000);
    });

    it("allows a request under the limit", async () => {
        const limiter = createRateLimiter(store, { limit: 5, windowSizeSeconds: 60, whiteList: [], blackList: [] });
        const res = makeRes();
        const next = makeNext();

        await limiter(makeReq(), res as unknown as Response, next);

        expect(next.called).toBe(true);
        expect(res._headers["X-RateLimit-Limit"]).toBe("5");
        expect(res._headers["X-RateLimit-Remaining"]).toBe("4");
    });

    it("blocks a request after limit is reached", async () => {
        const limiter = createRateLimiter(store, { limit: 2, windowSizeSeconds: 60, whiteList: [], blackList: [] });
        const req = makeReq();

        for (let i = 0; i < 2; i++) {
            await limiter(req, makeRes() as unknown as Response, makeNext());
        }

        const res = makeRes();
        const next = makeNext();
        await limiter(req, res as unknown as Response, next);

        expect(next.called).toBe(false);
        expect(res._status).toBe(429);
        expect((res._body as { error: string }).error).toBe("Too Many Requests");
        expect(res._headers["X-RateLimit-Remaining"]).toBe("0");
        expect(res._headers["Retry-After"]).toBeDefined();
    });

    it("blocks a blacklisted IP with 403", async () => {
        const limiter = createRateLimiter(store, {
            limit: 100,
            windowSizeSeconds: 60,
            whiteList: [],
            blackList: ["5.5.5.5"],
        });
        const res = makeRes();
        const next = makeNext();

        await limiter(makeReq({ ip: "5.5.5.5" }), res as unknown as Response, next);

        expect(next.called).toBe(false);
        expect(res._status).toBe(403);
        expect((res._body as { error: string }).error).toBe("Forbidden");
    });

    it("bypasses rate limiting for whitelisted IP", async () => {
        const limiter = createRateLimiter(store, {
            limit: 1,
            windowSizeSeconds: 60,
            whiteList: ["9.9.9.9"],
            blackList: [],
        });
        const req = makeReq({ ip: "9.9.9.9" });

        for (let i = 0; i < 5; i++) {
            const res = makeRes();
            const next = makeNext();
            await limiter(req, res as unknown as Response, next);
            expect(next.called).toBe(true);
            expect(res._headers["X-RateLimit-Remaining"]).toBe("1");
        }
    });

    it("sets correct rate limit headers on first request", async () => {
        const limiter = createRateLimiter(store, { limit: 10, windowSizeSeconds: 30, whiteList: [], blackList: [] });
        const res = makeRes();
        const next = makeNext();

        await limiter(makeReq(), res as unknown as Response, next);

        expect(res._headers["X-RateLimit-Limit"]).toBe("10");
        expect(res._headers["X-RateLimit-Remaining"]).toBe("9");
        expect(res._headers["X-RateLimit-Window"]).toBe("30");
        expect(res._headers["RateLimit-Policy"]).toBe("10;w=30");
        expect(res._headers["X-RateLimit-Reset"]).toBeDefined();
    });

    it("tracks counts per IP independently", async () => {
        const limiter = createRateLimiter(store, { limit: 2, windowSizeSeconds: 60, whiteList: [], blackList: [] });

        const reqA = makeReq({ ip: "10.0.0.1" });
        const reqB = makeReq({ ip: "10.0.0.2" });

        await limiter(reqA, makeRes() as unknown as Response, makeNext());
        await limiter(reqA, makeRes() as unknown as Response, makeNext());

        const resA = makeRes();
        const nextA = makeNext();
        await limiter(reqA, resA as unknown as Response, nextA);
        expect(nextA.called).toBe(false);
        expect(resA._status).toBe(429);

        const resB = makeRes();
        const nextB = makeNext();
        await limiter(reqB, resB as unknown as Response, nextB);
        expect(nextB.called).toBe(true);
    });

    it("tracks counts per path independently", async () => {
        const limiter = createRateLimiter(store, { limit: 1, windowSizeSeconds: 60, whiteList: [], blackList: [] });
        const sharedIp = "7.7.7.7";

        await limiter(makeReq({ ip: sharedIp, path: "/a" }), makeRes() as unknown as Response, makeNext());

        const res = makeRes();
        const next = makeNext();
        await limiter(makeReq({ ip: sharedIp, path: "/b" }), res as unknown as Response, next);

        expect(next.called).toBe(true);
    });

    it("allows burst requests up to limit + burstAllowance", async () => {
        const limiter = createRateLimiter(store, {
            limit: 2,
            windowSizeSeconds: 60,
            whiteList: [],
            blackList: [],
            burstAllowance: 2,
        });
        const req = makeReq({ ip: "3.3.3.3" });

        for (let i = 0; i < 4; i++) {
            const res = makeRes();
            const next = makeNext();
            await limiter(req, res as unknown as Response, next);
            expect(next.called).toBe(true);
        }

        const res = makeRes();
        const next = makeNext();
        await limiter(req, res as unknown as Response, next);
        expect(next.called).toBe(false);
        expect(res._status).toBe(429);
    });

    it("calls next on store errors (fail open)", async () => {
        const faultyStore: IStore = {
            get: async () => { throw new Error("store down"); },
            set: async () => null,
            delete: async () => {},
            close: async () => {},
        };

        const limiter = createRateLimiter(faultyStore, { limit: 5, windowSizeSeconds: 60, whiteList: [], blackList: [] });
        const next = makeNext();
        await limiter(makeReq(), makeRes() as unknown as Response, next);

        expect(next.called).toBe(true);
    });

    it("respects trustProxy and reads X-Forwarded-For", async () => {
        const limiter = createRateLimiter(store, {
            limit: 1,
            windowSizeSeconds: 60,
            whiteList: [],
            blackList: [],
            trustProxy: true,
        });
        const req = makeReq({ headers: { "x-forwarded-for": "8.8.8.8, 1.1.1.1" }, ip: "127.0.0.1" });

        await limiter(req, makeRes() as unknown as Response, makeNext());

        const res = makeRes();
        const next = makeNext();
        await limiter(req, res as unknown as Response, next);
        expect(next.called).toBe(false);
        expect(res._status).toBe(429);
    });
});
