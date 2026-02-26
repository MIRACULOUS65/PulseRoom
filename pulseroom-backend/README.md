# PulseRoom — Backend API

> 🚀 **Live:** https://pulseroom-0lny.onrender.com
> 🌐 **Frontend:** https://pulse-room-gold.vercel.app

Real-time WebSocket backend for PulseRoom — a synchronized YouTube watch-together platform. Built with NestJS, Socket.io, Prisma (Supabase PostgreSQL) and Redis (Upstash).

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | NestJS 11 (TypeScript) |
| Database | PostgreSQL via Supabase + Prisma ORM |
| Cache / Pub-Sub | Redis via Upstash (ioredis) |
| Auth | JWT (access 15m + refresh 7d) + Argon2 + HttpOnly cookies |
| WebSockets | Socket.io with JWT handshake validation |
| Deployment | Render (Free tier) |

## API Endpoints

| Method | Route | Auth | Description |
|---|---|---|---|
| POST | `/auth/signup` | — | Register new user |
| POST | `/auth/login` | — | Login, sets HttpOnly cookies |
| POST | `/auth/refresh` | cookie | Rotate refresh token |
| POST | `/auth/logout` | JWT | Clear cookies |
| POST | `/rooms` | JWT | Create room with YouTube URL |
| GET | `/rooms/:id` | JWT | Get room state |
| GET | `/health` | — | DB + Redis health check |
| GET | `/metrics` | — | Active rooms, sockets, events/min |

## WebSocket Events

| Event (emit) | Auth | Description |
|---|---|---|
| `JOIN_ROOM` | JWT | Join a room, receive canonical state |
| `PLAY` | Host only | Start playback for all |
| `PAUSE` | Host only | Pause for all |
| `SEEK` | Host only | Seek to timestamp |
| `SYNC_CHECK` | All | Client sends current time for drift check |
| `CHAT_MESSAGE` | All | Send a chat message (rate limited) |

## Local Development

```bash
# Install dependencies
npm install

# Set up environment
cp .env.example .env   # fill in your values

# Run in dev (watch mode)
npm run start:dev

# Production build
npm run build && npm run start:prod
```

### Required Environment Variables

```env
DATABASE_URL=          # Supabase PostgreSQL connection string
REDIS_URL=             # Upstash Redis URL (rediss://)
JWT_ACCESS_SECRET=     # 64+ char random secret
JWT_REFRESH_SECRET=    # 64+ char random secret (different from access)
FRONTEND_URL=          # https://pulse-room-gold.vercel.app
NODE_ENV=              # development | production
PORT=3000
```

## Project Structure

```
src/
├── auth/         # JWT auth, signup/login/logout/refresh
├── room/         # Room creation, YouTube URL extraction
├── realtime/     # Socket.io gateway, sync engine, drift correction
├── users/        # User module
├── infra/
│   ├── prisma/   # Database service
│   └── redis/    # Redis service + rate limiting + pub-sub
└── common/
    ├── guards/   # JwtAuthGuard
    ├── filters/  # Global exception filter
    └── middleware/ # Correlation ID
```

## Key Design Decisions

- **Version numbers** on room state prevent race conditions when multiple clients emit events simultaneously
- **Distributed lock** (Redis `SET NX`) ensures only one host-transfer happens at a time
- **Drift correction**: every 10s clients send `SYNC_CHECK`; server corrects if drift > 0.7s
- **HttpOnly cookies** + `sameSite: none` (prod) / `lax` (dev) for secure cross-origin auth
- **Rate limiting** on login (50 dev / 10 prod per 15 min) and chat (Redis token bucket)
