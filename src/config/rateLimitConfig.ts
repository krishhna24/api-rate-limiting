export interface RateLimitPolicy {
    limit: number;
    windowSizeSeconds: number;
    message?: string;
    whiteList: string[];
    blackList: string[];
    trustProxy?: boolean;
    burstAllowance?: number
}

export const defaultPolicy: RateLimitPolicy = {
    limit: 100,
    windowSizeSeconds: 60,
    message: "Too many requests. Please try again later.",
    whiteList: ["127.0.0.1", "::1"], // Always whitelist localhost
    blackList: [],
    trustProxy: false,
    burstAllowance: 0,
}

export const routePolicy: Record<string, Partial<RateLimitPolicy>> = {
    "/api/auth/login": {
        limit: 5,
        windowSizeSeconds: 60,
        message: "Too many login attempts. Try again in a minute.",
        burstAllowance: 0, // Zero tolerance on auth routes
    },
    "/api/auth/register": {
        limit: 3,
        windowSizeSeconds: 300, // 5-minute
        message: "Registration limit reached.",
    },
    "/api/data": {
        limit: 200,
        windowSizeSeconds: 60,
        burstAllowance: 20, // Allow short bursts for data-heavy clients
    },
    "/health": {
        limit: 1000, // Health checks should never be blocked
        windowSizeSeconds: 60,
    },
}
