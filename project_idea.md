# PulseRoom — Project Overview

> **Status:** V1 Live ✅
> **Frontend:** https://pulse-room-gold.vercel.app
> **Backend:** https://pulseroom-0lny.onrender.com

## What is PulseRoom?

PulseRoom is a real-time synchronized YouTube watch-together platform. Authenticated users can create a room, paste a YouTube link, share the URL with friends, and everyone watches in perfect sync — with live chat, drift correction, and host controls.

This is not a toy app. It is a real-time distributed system MVP built to demonstrate production-level engineering.

## Core Features (V1)

### 1. Authentication
- Email + password signup/login
- Argon2 password hashing
- JWT access token (15 min) + refresh token (7 days, rotated)
- HttpOnly secure cookies — no tokens in localStorage

### 2. Room Management
- Paste any YouTube URL (watch, shorts, youtu.be, embed)
- System extracts `videoId`, creates a unique room (UUID)
- Creator becomes host automatically
- Any user can join via room link or ID

### 3. Real-Time Sync Engine
- WebSocket gateway (Socket.io / NestJS)
- Events: `PLAY`, `PAUSE`, `SEEK`, `SYNC_CHECK`, `CHAT_MESSAGE`, `HOST_TRANSFER`
- Version numbers on each event prevent race conditions
- If host disconnects, host role transfers automatically to next participant

### 4. Drift Correction
- Every 10 seconds, clients send their current playback timestamp
- Server compares against canonical room state
- If drift > 0.7 seconds → correction event emitted to that client

### 5. Role-Based Control
- Only the host can Play / Pause / Seek
- Participants see a live-updating participant list
- "You" label on own messages and participant entry

### 6. Live Chat
- Real-time message broadcast over same WebSocket connection
- Redis token-bucket rate limiting per socket

### 7. Redis (Upstash) — Real Usage
- Room state caching (`room:{roomId}`)
- Distributed lock for host switching
- Rate limiting (login + chat)
- Pub/Sub infrastructure (future horizontal scaling)

### 8. Observability
- Structured logging (Winston) with correlation IDs
- `/health` endpoint (DB + Redis)
- `/metrics` endpoint (active rooms, sockets, events/min, drift corrections)

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, Zustand, Axios, Socket.io-client |
| Backend | NestJS 11, Socket.io, Passport JWT |
| Database | PostgreSQL — Supabase |
| Cache | Redis — Upstash |
| Deployment | Vercel (frontend) + Render (backend) |

## What This Demonstrates

- Real-time systems design (WebSocket, event-driven)
- Version conflict prevention
- Distributed caching and locking
- Drift correction algorithm
- Secure authentication (HttpOnly cookies, token rotation)
- Rate limiting
- Graceful shutdown and observability
- Deployment awareness across multiple free-tier services

## What's NOT in V1 (Future)

- WebRTC video/audio chat
- Kafka / message queues
- Kubernetes / microservices
- Mobile app
- Playlist support / queuing