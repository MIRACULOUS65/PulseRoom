# PulseRoom — Frontend

> 🌐 **Live:** https://pulse-room-gold.vercel.app
> ⚙️ **Backend API:** https://pulseroom-0lny.onrender.com

Next.js 16 frontend for PulseRoom — create a room, paste a YouTube link, and watch together in perfect sync with live chat.

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, TypeScript) |
| State | Zustand |
| HTTP Client | Axios (with cookie support + auto-refresh interceptor) |
| Real-time | Socket.io-client |
| Deployment | Vercel |

## Pages

| Route | Description |
|---|---|
| `/` | Home — create a room or join via link |
| `/signup` | Register a new account |
| `/login` | Sign into your account |
| `/room/[roomId]` | Watch room — YouTube player, chat, host controls |

## Local Development

```bash
npm install
npm run dev
# → http://localhost:3001
```

### Required Environment Variables

```env
NEXT_PUBLIC_API_URL=https://pulseroom-0lny.onrender.com
NEXT_PUBLIC_WS_URL=https://pulseroom-0lny.onrender.com
```

For local dev, set these in `.env.local`:
```env
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_WS_URL=http://localhost:3000
```

## Key Features

- **Synchronized playback** — host controls Play / Pause / Seek for all viewers
- **Drift correction** — every 10s, the app checks for drift and auto-corrects if > 0.7s
- **Live chat** — real-time chat over the same WebSocket connection
- **Join via link** — paste a room URL or ID to join as a viewer
- **Auth persistence** — session restored via HttpOnly cookie on every page load
- **Muted autoplay** — starts muted to satisfy browser autoplay policies; 🔊 unmute button provided
