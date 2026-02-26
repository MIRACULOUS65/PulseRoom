# PulseRoom — Architecture

> **Frontend:** https://pulse-room-gold.vercel.app
> **Backend:** https://pulseroom-0lny.onrender.com | **Health:** https://pulseroom-0lny.onrender.com/health

## System Architecture

```
Browser (Next.js 16 — Vercel)
    │
    ├── HTTP (Axios + HttpOnly cookies)
    │       └── REST API (NestJS — Render)
    │               ├── /auth/*      → Argon2, JWT, Prisma
    │               ├── /rooms/*     → Room CRUD, Redis cache
    │               └── /health /metrics
    │
    └── WebSocket (Socket.io-client)
            └── WS Gateway (NestJS — Render)
                    ├── JWT handshake validation
                    ├── JOIN_ROOM / PLAY / PAUSE / SEEK
                    ├── SYNC_CHECK (drift correction)
                    └── CHAT_MESSAGE (rate limited)
                            │
                    ┌───────┴────────┐
                    │                │
              PostgreSQL          Redis (Upstash)
              (Supabase)          ├── Room state cache
              ├── users           ├── Distributed lock
              ├── rooms           ├── Rate limiting
              └── refresh_tokens  └── Pub/Sub (scaling)
```

## Module Breakdown

### Backend (`pulseroom-backend/src/`)

| Module | Responsibility |
|---|---|
| `auth/` | Signup, login, logout, refresh. JWT strategy, Argon2 hashing |
| `room/` | Room creation, YouTube URL parsing, Redis cache |
| `realtime/` | Socket.io gateway, sync engine, drift detection, host transfer |
| `users/` | User module (extendable for profiles) |
| `infra/prisma/` | Singleton Prisma client with graceful disconnect |
| `infra/redis/` | ioredis wrapper — get/set/del, rate limiting, pub/sub, locks |
| `common/guards/` | `JwtAuthGuard` (REST) |
| `common/filters/` | Global exception filter with correlation ID |
| `common/middleware/` | Correlation ID injection per request |
| `health/` | `/health` — checks DB + Redis connectivity |
| `metrics/` | `/metrics` — live telemetry |

### Frontend (`pulseroom-frontend/src/`)

| Directory | Responsibility |
|---|---|
| `app/` | Next.js App Router pages (`/`, `/login`, `/signup`, `/room/[roomId]`) |
| `components/AuthProvider` | Restores session silently on app boot via cookie |
| `stores/authStore` | Zustand — user, accessToken, login/signup/logout actions |
| `stores/roomStore` | Zustand — videoId, participants, chat messages, playback state |
| `lib/api` | Axios instance with auto-refresh interceptor (skips `/auth/refresh` itself) |

## Auth Flow

```
1. POST /auth/login → server sets HttpOnly cookies (access_token + refresh_token)
2. All API calls send cookies automatically (withCredentials: true)
3. On 401 (any route except /auth/refresh) → Axios interceptor →
       POST /auth/refresh → rotate tokens → retry original request
4. On app boot → AuthProvider → POST /auth/refresh → restore Zustand state
5. JWT strategy reads from: cookie access_token OR Authorization: Bearer header
```

## Room + Sync Flow

```
1. POST /rooms { youtubeUrl } → server extracts videoId → creates Room in DB + Redis
2. Client navigates to /room/:id → GET /rooms/:id → loads initial state
3. Client connects WebSocket (auth: { token: accessToken })
4. Gateway validates JWT → adds socket to room channel
5. Gateway emits ROOM_STATE → client initializes YouTube IFrame player
6. Host presses Play → emits PLAY { timestamp, version }
7. Gateway: validates host, acquires Redis lock, increments version
8. Gateway: broadcasts PLAYBACK_EVENT to all in room
9. Participants: receive event → seekTo + playVideo
10. Every 10s: clients emit SYNC_CHECK { currentTime }
11. Gateway: compare with canonical state → if drift > 0.7s → emit CORRECTION
```

## Deployment

| Service | Platform | URL |
|---|---|---|
| Frontend | Vercel | https://pulse-room-gold.vercel.app |
| Backend | Render (Free) | https://pulseroom-0lny.onrender.com |
| Database | Supabase (Free) | PostgreSQL — ap-south-1 |
| Redis | Upstash (Free) | helped-garfish-57225 |

### Render Build Config
- **Build Command:** `npm install --include=dev && npm run build`
- **Start Command:** `npm run start:prod`
- **postinstall:** `prisma generate` (auto runs after install)

### Vercel Build Config
- **Root Directory:** `pulseroom-frontend`
- **Framework:** Next.js (auto-detected)