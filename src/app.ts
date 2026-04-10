import express from "express";
import { MemoryStore } from "./store/MemoryStore.ts";
import { createRateLimiter } from "./middleware/rateLimiter.ts";
import { defaultPolicy, routePolicy } from "./config/rateLimitConfig.ts";
import { healthRouter } from "./routes/health.ts"
import { apiRouter } from "./routes/api.ts";


const app = express();
app.use(express.json());

app.set("trust proxy", 1);


const store = new MemoryStore(30_000); // cleanup every 30s

const globalLimiter = createRateLimiter(store, {
    ...defaultPolicy,
    trustProxy: true,
});
app.use(globalLimiter);


const authLimiter = createRateLimiter(store, {
    ...defaultPolicy,
    ...routePolicy["/api/auth/login"],
    trustProxy: true,
});

const dataLimiter = createRateLimiter(store, {
    ...defaultPolicy,
    ...routePolicy["/api/data"],
    trustProxy: true,
});

app.use("/api/auth", authLimiter);
app.use("/api/data", dataLimiter);

app.use("/health", healthRouter);
app.use("/api", apiRouter);

app.use((err: Error, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error("[App Error]", err);
    res.status(500).json({ error: "Internal Server Error" });
});

const shutdown = async () => {
    console.log("Shutting down...");
    await store.close();
    process.exit(0);
};

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

const PORT = process.env.PORT ?? 3000;
app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT} `);
});

export default app;
