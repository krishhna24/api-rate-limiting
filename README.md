# api-rate-limiter

A lightweight, configurable API rate limiting middleware for Express — built with TypeScript and Bun.

---

## Overview

`api-rate-limiter` provides IP-based request throttling as an Express middleware. It supports both in-memory and Redis-backed stores, per-route policy overrides, IP whitelisting/blacklisting, burst allowance, and proxy-trust configuration — all with a clean, composable API.

## Features

- **Dual store support** — in-memory (zero dependencies) or Redis via `ioredis`
- **Per-route policies** — set different limits, window sizes, and messages per endpoint
- **IP whitelist / blacklist** — bypass or block specific clients outright
- **Burst allowance** — permit short traffic spikes above the base limit
- **Proxy-aware** — optionally trust `X-Forwarded-For` headers
- **Atomic Redis ops** — Lua-scripted get-set to avoid race conditions

## Stack

| Layer      | Technology              |
|------------|-------------------------|
| Runtime    | [Bun](https://bun.sh)   |
| Framework  | Express                 |
| Language   | TypeScript              |
| Store      | In-memory / Redis       |

## Getting Started

```bash
# Install dependencies
bun install

# Start the server
bun run src/app.ts
```

## Project Structure

```
src/
├── config/         # Default policy + per-route overrides
├── middleware/     # Core rate limiter middleware factory
├── routes/         # API and health check routes
├── store/          # IStore interface, MemoryStore, RedisStore
└── utils/          # IP extraction, logger
```

---

> Work in progress — store integration and sliding window logic are actively being built out.
