import type { Request } from "express";
import net from "net";

export function extractClientIP(
    req: Request,
    trustProxy: boolean = false
): string | null {
    if (trustProxy) {
        const forwarded = req.headers["x-forwarded-for"];

        if (forwarded) {
            const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;

            if (typeof raw === "undefined") return null;

            const ips = raw
                .split(",")
                .map(ip => ip.trim())
                .filter(Boolean);

            for (const ip of ips) {
                const clean = normalizeIP(ip);
                if (clean && net.isIP(clean)) {
                    return clean;
                }
            }
        }

        const realIP = req.headers["x-real-ip"];
        if (typeof realIP === "string") {
            const clean = normalizeIP(realIP);
            if (clean && net.isIP(clean)) {
                return clean;
            }
        }
    }

    const fallback = normalizeIP(req.socket.remoteAddress);
    return fallback && net.isIP(fallback) ? fallback : "unknown";
}

function normalizeIP(ip?: string | null): string | null {
    if (!ip) return null;

    const noPort = ip.replace(/:\d+$/, "");

    if (noPort.startsWith("::ffff:")) {
        return noPort.substring(7);
    }

    return noPort;
}
