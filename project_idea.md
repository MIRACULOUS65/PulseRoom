🧠 Project Name (Working)

SyncTube (or anything similar)

A real-time “Watch Together” platform where authenticated users can:

Create a room from a YouTube link

Share room link

Watch in synchronized playback

Chat in real-time

Handle drift correction

Transfer host

Scale architecturally

This is not a toy app.
It is a real-time distributed system MVP.

🎯 Final Scope (What We ARE Building)
1️⃣ Authentication System

Email + password signup/login

Argon2 hashing

JWT access token (short-lived)

Refresh token rotation

HttpOnly secure cookies

Tech:

NestJS

PostgreSQL (Supabase free)

Prisma ORM

2️⃣ Room Management System

User can:

Paste YouTube link

System extracts videoId

Create unique room (UUID)

Become host automatically

Share room URL

Room model includes:

hostId

videoId

isPlaying

currentTime

version number

active participants count

3️⃣ Real-Time Sync Engine (Core Engineering Part)

Using:

WebSocket gateway (NestJS)

Redis Pub/Sub (Upstash free tier)

We implement:

Event-based synchronization

Events:

PLAY

PAUSE

SEEK

SYNC_CHECK

HOST_TRANSFER

Each event includes:

{
  "type": "PLAY",
  "timestamp": 124.2,
  "version": 31
}

Version prevents race conditions.

4️⃣ Drift Correction Algorithm

Every 10 seconds:

Client sends current timestamp

Server compares with canonical state

If drift > 0.7 sec → correction emitted

This makes it production-like.

5️⃣ Role-Based Room Control

Only host can control playback

Host auto-transfers if disconnected

Participants list updates live

This adds system design depth.

6️⃣ Real-Time Chat (Same Socket Layer)

Message rate limiting (Redis token bucket)

Basic profanity filtering (optional AI later)

Event-driven message broadcast

7️⃣ Redis Usage (Not Fake, Real Purpose)

Using:
Upstash

For:

Pub/Sub across instances (future-proof scaling)

Rate limiting

Active room caching

Distributed lock for host switching

Even though deployed on one instance, architecture supports horizontal scaling.

8️⃣ Clean Backend Architecture

Using:
NestJS

Structure:

src/
 ├── auth/
 ├── room/
 ├── realtime/
 ├── user/
 ├── infra/
 ├── common/

Domain-driven modular design.

9️⃣ Observability Layer

Structured logging (Winston)

Correlation ID per request

Metrics endpoint /metrics

Health check /health

This screams production awareness.

🔟 Deployment (Free but Serious)

Frontend:
Vercel

Backend:
Render

Database:
Supabase

Redis:
Upstash

Everything free-tier compatible.

🚀 What We Are NOT Building (Yet)

❌ Kubernetes
❌ Kafka
❌ Microservices split
❌ TURN server
❌ AWS infrastructure
❌ WebRTC video chat (Phase 2)

We are building scalable-by-design, not overengineered.

📈 What This Project Demonstrates

This project shows recruiters:

Real-time systems knowledge

WebSocket architecture

Event-driven design

Version conflict prevention

Distributed caching

Rate limiting

Drift correction algorithm

Graceful shutdown

Clean modular backend design

Deployment awareness

Scalability planning