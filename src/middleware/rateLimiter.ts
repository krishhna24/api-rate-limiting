import type { NextFunction, Request, Response } from "express";
import { defaultPolicy, type RateLimitPolicy } from "../config/rateLimitConfig";
import type { IStore } from "../store/IStore";
import { extractClientIP } from "../utils/ipExtractor";

const setRateLimitHeaders = (
    res: Response,
    limit: number,
    remaining: number,
    resetTimestamp: number,
    windowSeconds: number
) => {
    res.set({
        "X-RateLimit-Limit": String(limit),
        "X-RateLimit-Remaining": String(remaining),
        "X-RateLimit-Reset": String(resetTimestamp),
        "X-RateLimit-Window": String(windowSeconds),
        "RateLimit-Policy": `${limit};w=${windowSeconds}`,
    });
};

export const createRateLimiter = (
    store: IStore,
    policy: Partial<RateLimitPolicy> = {}
) => {
    const config: RateLimitPolicy = { ...defaultPolicy, ...policy };

    return async function rateLimiterMiddleware(
        req: Request,
        res: Response,
        next: NextFunction
    ): Promise<void> {
        const clientIp = extractClientIP(req, config.trustProxy ?? false);
        if (!clientIp) return;

        const storeKey = `rl:${clientIp}:${req.path}`;

        if (config.blackList?.includes(clientIp)) {
            res.status(403).json({
                error: "Forbidden",
                message: "Your IP has been blocked",
            });
            return;
        }

        if (config.whiteList?.includes(clientIp)) {
            setRateLimitHeaders(
                res,
                config.limit,
                config.limit,
                0,
                config.windowSizeSeconds
            );
            next();
            return;
        }

        const now = Date.now();
        const windowMs = config.windowSizeSeconds * 1000;

        try {
            let state = await store.get(storeKey);

            let previousCount = 0;
            let currentCount = 0;
            let windowStart = now;

            if (state) {
                const elapsed = now - state.windowStart;

                if (elapsed >= windowMs) {
                    // Window shift
                    if (elapsed >= windowMs * 2) {
                        previousCount = 0;
                    } else {
                        previousCount = state.currentCount;
                    }
                    currentCount = 0;
                    windowStart = now;
                } else {
                    // Sliding window calculation
                    previousCount = state.previousCount;
                    currentCount = state.currentCount;
                    windowStart = state.windowStart;

                    const elapsedRatio = elapsed / windowMs;
                    const weightedPrevious =
                        previousCount * (1 - elapsedRatio);
                    const effectiveCount =
                        weightedPrevious + currentCount;

                    const effectiveLimit =
                        config.limit + (config.burstAllowance ?? 0);

                    if (effectiveCount >= effectiveLimit) {
                        const resetAt = Math.ceil(
                            (windowStart + windowMs) / 1000
                        );
                        const retryAfter =
                            resetAt - Math.floor(now / 1000);

                        res.set({
                            "X-RateLimit-Limit": String(config.limit),
                            "X-RateLimit-Remaining": "0",
                            "X-RateLimit-Reset": String(resetAt),
                            "Retry-After": String(retryAfter),
                        });

                        res.status(429).json({
                            error: "Too Many Requests",
                            message: "Rate limit exceeded",
                        });
                        return;
                    }
                }
            }

            currentCount += 1;

            const resetTimestamp = Math.ceil(
                (windowStart + windowMs) / 1000
            );

            const remaining = Math.max(
                0,
                config.limit - currentCount
            );

            await store.set(storeKey, {
                previousCount,
                currentCount,
                windowStart,
            }, windowMs);

            setRateLimitHeaders(
                res,
                config.limit,
                remaining,
                resetTimestamp,
                config.windowSizeSeconds
            );

            next();
        } catch (error) {
            console.error("Rate limiter error:", error);
            next();
        }
    };
};
