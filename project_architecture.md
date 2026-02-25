🧠 Project: SyncTube — Real-Time Watch Platform
1️⃣ High-Level System Architecture
Client (Next.js - TypeScript)
        |
        | HTTPS + WebSocket
        ↓
NestJS Backend (Render)
 ├── REST API
 ├── WebSocket Gateway
 ├── Auth Module
 ├── Room Module
 ├── Realtime Module
 └── Metrics Module
        |
        ├── PostgreSQL (Supabase)
        └── Redis (Upstash)
Deployed on:

Vercel (Frontend)

Render (Backend)

Supabase (Postgres)

Upstash (Redis)

Backend framework:

NestJS

2️⃣ Tech Stack (Finalized)
Frontend
Next.js (App Router)

TypeScript

TailwindCSS

Zustand (state)

Socket.io-client

YouTube IFrame API

Backend
NestJS

Prisma ORM

PostgreSQL

Redis

JWT (Access + Refresh)

Argon2

Winston logging

3️⃣ Detailed Workflow
🔐 A. Authentication Flow
Signup
User submits email + password

Backend:

Hash password with Argon2

Store in PostgreSQL

Generate:

Access Token (15 min)

Refresh Token (7 days)

Refresh token stored in DB

Sent as HttpOnly cookie

Login
Verify password

Issue new access + refresh tokens

Attach correlation ID to request

Security additions:

Rate limit login attempts (Redis)

Secure cookies

Strict CORS

🏠 B. Room Creation Workflow
Step 1 — User Pastes YouTube Link
Frontend extracts:

https://youtube.com/watch?v=VIDEO_ID
Backend receives:

POST /rooms
Step 2 — Backend Actions
Validate JWT

Extract videoId

Create Room record:

{
  id: uuid,
  hostId: userId,
  videoId,
  isPlaying: false,
  currentTime: 0,
  version: 0
}
Cache room in Redis

Return room URL

🔌 C. Join Room (WebSocket Connection)
Client connects to WebSocket

Sends:

JOIN_ROOM { roomId }
Backend:

Validates JWT

Adds socket to room

Stores active participant in Redis

Sends current canonical state

Client syncs immediately.

🎬 D. Playback Sync Workflow (Core Engineering)
PLAY Event
Host presses Play.

Client sends:

{
  type: "PLAY",
  timestamp: 124.3,
  version: 4
}

Backend Flow
Verify sender is host

Acquire Redis distributed lock

Increment version

Update:

PostgreSQL

Redis cache

Publish event via Redis Pub/Sub

Broadcast to room

All clients receive identical event.

⏱ E. Drift Correction Workflow
Every 10 seconds:

Client sends:

SYNC_CHECK { currentTime }
Backend:

Compare with canonical room time

If drift > 0.7 sec:

Emit correction event

Prevents long-term desync.

💬 F. Chat Workflow
Client:

CHAT_MESSAGE { text }
Backend:

Rate limit using Redis token bucket

Store message optionally

Broadcast to room

🔁 G. Host Transfer Logic
If host disconnects:

Redis detects active participants

First participant becomes new host

Emit:

HOST_TRANSFER
Prevents room collapse.

4️⃣ Database Architecture (PostgreSQL)
Users
id (uuid)

email

password_hash

created_at

Rooms
id

host_id

video_id

is_playing

current_time

version

created_at

Participants
room_id

user_id

joined_at

Relational integrity enforced.

5️⃣ Redis Architecture (Important)
Using:
Upstash

Redis used for:

1. Pub/Sub
WebSocket scaling simulation.

2. Caching
room:{roomId}
3. Rate Limiting
rate:userId
4. Distributed Lock
lock:roomId
Even with one backend instance,
system is horizontally scalable by design.

6️⃣ Failure Handling Strategy
Backend crash
Redis still holds room state

Clients reconnect

Rehydrate from DB

Render cold start
Room state persisted in DB

Sync after restart

User reconnect
Client auto-rejoins room

Fetch latest state

7️⃣ Observability Layer
Add:

Correlation ID middleware

Structured logs (Winston)

Metrics endpoint:

/metrics
Track:

Active rooms

Active sockets

Events per minute

Drift corrections

Add:

/health
Check DB + Redis connectivity.

8️⃣ Scalability Strategy (Future Ready)
If traffic increases:

Add second backend instance

Use Redis adapter for Socket.io

Add load balancer

Move from Render to AWS

Migration path is clean.

Cloud upgrade path:
Amazon Web Services

9️⃣ Security Considerations
JWT verification on WebSocket handshake

Role-based event validation

Strict CORS policy

Secure cookies

Input validation via DTOs

Rate limiting via Redis

🔟 Final Architecture Summary
This system is:

Event-driven

State-synchronized

Redis-backed

Version-controlled

Horizontally scalable by design

Free-hosted

Production-structured

🎯 What You Built (Interview Version)
You built:

A real-time, event-driven distributed synchronization system using WebSockets, Redis Pub/Sub, and PostgreSQL, deployed on free-tier cloud infrastructure with horizontal scalability support.

That’s backend engineering.