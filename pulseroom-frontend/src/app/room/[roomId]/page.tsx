'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { io, Socket } from 'socket.io-client';
import api from '@/lib/api';
import { useRoomStore } from '@/stores/roomStore';
import { useAuthStore } from '@/stores/authStore';

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: () => void;
  }
}

export default function RoomPage() {
  const params = useParams();
  const router = useRouter();
  const roomId = params.roomId as string;

  const {
    videoId, hostId, isPlaying, participants, messages,
    isDriftCorrecting, setRoomState, addMessage, addParticipant, removeParticipant,
    setDriftCorrecting, reset,
  } = useRoomStore();

  // BUG FIX #1: Pull userId from the auth store instead of a blank local state
  const { accessToken, user } = useAuthStore();
  const userId = user?.id || '';

  const socketRef = useRef<Socket | null>(null);
  const playerRef = useRef<any>(null);
  const playerReady = useRef(false);
  const syncInterval = useRef<NodeJS.Timeout | null>(null);
  // BUG FIX #3: Track whether the socket is already set up (prevents React StrictMode double-mount duplication)
  const bootstrapped = useRef(false);
  // BUG FIX #4: When PLAYBACK_EVENT arrives before player is ready, queue the action
  const pendingAction = useRef<{ type: string; timestamp: number } | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const [muted, setMuted] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // BUG FIX #1: isHost now correctly derived because userId comes from auth store
  const isHost = !!userId && userId === hostId;

  // ─── Load YouTube IFrame API ─────────────────────────────────────────────
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!window.YT) {
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(tag);
    }
  }, []);

  // Create the YouTube player. Guards against calling seekTo before onReady fires.
  const initPlayer = useCallback((vid: string, startTime = 0, autoplay = false) => {
    if (typeof window === 'undefined' || !window.YT?.Player) return;

    if (playerRef.current) {
      // Player object exists — but only call seekTo if onReady has already fired.
      // If not ready yet, store as a pending action so onReady picks it up.
      if (playerReady.current) {
        playerRef.current.seekTo(startTime, true);
        if (autoplay) playerRef.current.playVideo();
      } else {
        // Queue it — onReady will execute this once the player is truly ready
        pendingAction.current = { type: autoplay ? 'PLAY' : 'SEEK', timestamp: startTime };
      }
      return;
    }

    playerRef.current = new window.YT.Player('yt-player', {
      videoId: vid,
      playerVars: {
        controls: 1,
        modestbranding: 1,
        rel: 0,
        start: Math.floor(startTime),
        mute: 1,        // Start muted — browser autoplay policy requires this
        autoplay: autoplay ? 1 : 0,
      },
      events: {
        onReady: (event: any) => {
          playerReady.current = true;
          event.target.seekTo(startTime, true);
          if (autoplay) event.target.playVideo();
          // Execute any action that arrived before player was ready
          if (pendingAction.current) {
            const { type, timestamp } = pendingAction.current;
            pendingAction.current = null;
            event.target.seekTo(timestamp, true);
            if (type === 'PLAY') event.target.playVideo();
            else if (type === 'PAUSE') event.target.pauseVideo();
          }
        },
        onStateChange: (event: any) => {
          if (event.data === 1) setMuted(event.target.isMuted());
        },
      },
    });
  }, []);

  // Safely control the player, queuing if not ready
  const safeSeekAndPlay = useCallback((type: string, timestamp: number) => {
    if (!playerRef.current || !playerReady.current) {
      // Queue this action; will be executed once player is ready
      pendingAction.current = { type, timestamp };
      return;
    }
    playerRef.current.seekTo(timestamp, true);
    if (type === 'PLAY') playerRef.current.playVideo();
    else if (type === 'PAUSE') playerRef.current.pauseVideo();
  }, []);

  // ─── Main socket connection ──────────────────────────────────────────────
  useEffect(() => {
    // BUG FIX #3: Prevent double-mount from React StrictMode registering handlers twice
    if (bootstrapped.current) return;
    bootstrapped.current = true;

    reset();

    const bootstrap = async () => {
      try {
        // Fetch room state via HTTP (uses HttpOnly cookie for auth)
        const roomRes = await api.get(`/rooms/${roomId}`);
        const { videoId: vid, hostId: hId, isPlaying: playing, currentTime: ct, version: v } = roomRes.data;
        setRoomState({ roomId, videoId: vid, hostId: hId, isPlaying: playing, currentTime: ct, version: v });

        // AuthProvider runs async — wait up to 2s for it to populate accessToken
        let token = useAuthStore.getState().accessToken;
        if (!token) {
          await new Promise<void>((resolve) => {
            const start = Date.now();
            const check = setInterval(() => {
              token = useAuthStore.getState().accessToken;
              if (token || Date.now() - start > 2000) { clearInterval(check); resolve(); }
            }, 100);
          });
        }

        // Connect WebSocket with JWT token
        const socket = io(process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3000', {
          auth: { token },
          withCredentials: true,
          transports: ['websocket'],
        });
        socketRef.current = socket;

        socket.on('connect', () => {
          setConnected(true);
          socket.emit('JOIN_ROOM', { roomId });
        });

        socket.on('connect_error', (err) => {
          console.error('WS connect error:', err.message);
          setConnected(false);
        });

        socket.on('disconnect', () => setConnected(false));

        // BUG FIX #4: ROOM_STATE: always initialize the player when we get canonical state
        socket.on('ROOM_STATE', (data) => {
          setRoomState({
            hostId: data.hostId,
            videoId: data.videoId || vid,
            isPlaying: data.isPlaying,
            currentTime: data.currentTime,
            version: data.version,
            participants: data.participants || [],
          });

          const videoToPlay = data.videoId || vid;
          if (!videoToPlay) return;

          // Give the YT API a moment to be ready on the page
          const tryInit = () => {
            if (window.YT?.Player) {
              initPlayer(videoToPlay, data.currentTime, data.isPlaying);
            } else {
              // Not ready yet: attach callback
              const existing = window.onYouTubeIframeAPIReady;
              window.onYouTubeIframeAPIReady = () => {
                existing?.();
                initPlayer(videoToPlay, data.currentTime, data.isPlaying);
              };
            }
          };
          tryInit();
        });

        // BUG FIX #4: Use safeSeekAndPlay so if player isn't ready, the action is queued
        socket.on('PLAYBACK_EVENT', (data) => {
          setRoomState({
            isPlaying: data.type === 'PLAY' ? true : data.type === 'PAUSE' ? false : undefined,
            currentTime: data.timestamp,
            version: data.version,
          });
          safeSeekAndPlay(data.type, data.timestamp);
        });

        socket.on('SYNC_CORRECTION', (data) => {
          setDriftCorrecting(true);
          safeSeekAndPlay('SEEK', data.currentTime);
          setTimeout(() => setDriftCorrecting(false), 2000);
        });

        // BUG FIX #3: Chat messages arrive once via broadcast from server; no local duplicate
        socket.on('CHAT_BROADCAST', (msg) => addMessage(msg));

        socket.on('HOST_TRANSFER', (data) => setRoomState({ hostId: data.newHostId }));
        socket.on('PARTICIPANT_JOINED', (data) => addParticipant(data.userId));
        socket.on('PARTICIPANT_LEFT', (data) => removeParticipant(data.userId));
        socket.on('error', (err) => console.warn('WS error:', err.message));

        // Drift check every 10s
        syncInterval.current = setInterval(() => {
          if (playerReady.current && playerRef.current) {
            const currentTime = playerRef.current.getCurrentTime?.() || 0;
            socket.emit('SYNC_CHECK', { roomId, currentTime });
          }
        }, 10000);

      } catch (err: any) {
        if (err.response?.status === 401) router.push('/login');
        else setError('Room not found or access denied');
      }
    };

    bootstrap();

    return () => {
      bootstrapped.current = false;
      socketRef.current?.disconnect();
      socketRef.current = null;
      if (syncInterval.current) clearInterval(syncInterval.current);
      if (playerRef.current) {
        try { playerRef.current.destroy(); } catch {}
        playerRef.current = null;
        playerReady.current = false;
      }
      reset();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId]);

  // Auto-scroll chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ─── Playback controls ──────────────────────────────────────────────────
  const emitPlay = () => {
    const t = playerRef.current?.getCurrentTime?.() || 0;
    socketRef.current?.emit('PLAY', { roomId, timestamp: t });
  };
  const emitPause = () => {
    const t = playerRef.current?.getCurrentTime?.() || 0;
    socketRef.current?.emit('PAUSE', { roomId, timestamp: t });
  };
  const emitSeek = (t: number) => {
    socketRef.current?.emit('SEEK', { roomId, timestamp: t });
  };

  const toggleMute = () => {
    if (!playerRef.current) return;
    if (playerRef.current.isMuted()) {
      playerRef.current.unMute();
      setMuted(false);
    } else {
      playerRef.current.mute();
      setMuted(true);
    }
  };

  const sendChat = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    socketRef.current?.emit('CHAT_MESSAGE', { roomId, text: chatInput.trim() });
    setChatInput('');
  };

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (error) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: '16px' }}>
      <span style={{ fontSize: '48px' }}>😞</span>
      <p style={{ color: 'var(--text-secondary)', fontSize: '16px' }}>{error}</p>
      <button className="btn-primary" onClick={() => router.push('/')}>Go Home</button>
    </div>
  );

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg-primary)' }}>
      {/* Header */}
      <header style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '12px 20px', borderBottom: '1px solid var(--border)',
        background: 'rgba(0,0,0,0.3)', backdropFilter: 'blur(12px)',
        flexShrink: 0,
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontWeight: 800, fontSize: '16px' }}>🎬 PulseRoom</span>
          <div style={{
            display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px',
            background: 'var(--bg-card)', border: '1px solid var(--border)',
            borderRadius: '100px', fontSize: '12px', color: 'var(--text-secondary)',
          }}>
            <div className="pulse-dot" style={{ background: connected ? 'var(--success)' : 'var(--error)' }} />
            {connected ? 'Live' : 'Reconnecting...'}
          </div>
          {isDriftCorrecting && (
            <div style={{ padding: '4px 10px', background: 'rgba(168,85,247,0.15)', border: '1px solid rgba(168,85,247,0.3)', borderRadius: '100px', fontSize: '12px', color: '#a855f7' }}>
              ⟳ Syncing...
            </div>
          )}
          {isHost && (
            <div style={{ padding: '4px 10px', background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: '100px', fontSize: '12px', color: '#10b981' }}>
              👑 You are Host
            </div>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
            {participants.length} watching
          </span>
          <button className="btn-ghost" onClick={copyLink} style={{ fontSize: '13px', padding: '6px 14px' }}>
            {copied ? '✓ Copied!' : '🔗 Share'}
          </button>
        </div>
      </header>

      {/* Main layout */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>
        {/* Video + controls */}
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {/* Video */}
          <div style={{ flex: 1, background: '#000', position: 'relative', minHeight: 0 }}>
            <div id="yt-player" style={{ width: '100%', height: '100%' }} />
            {!videoId && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexDirection: 'column', gap: '12px' }}>
                <span style={{ fontSize: '48px' }}>🎬</span>
                <p>Connecting to room...</p>
              </div>
            )}
          </div>

          {/* Playback controls */}
          <div style={{
            padding: '12px 20px', background: 'rgba(0,0,0,0.5)', backdropFilter: 'blur(12px)',
            borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px',
            flexShrink: 0,
          }}>
            {/* BUG FIX #2: Unmute button always visible for everyone */}
            <button
              className="btn-ghost"
              onClick={toggleMute}
              style={{ padding: '8px 14px', fontSize: '18px', minWidth: '44px' }}
              title={muted ? 'Unmute' : 'Mute'}
            >
              {muted ? '🔇' : '🔊'}
            </button>

            {/* BUG FIX #1: isHost now works — buttons are visible for the host */}
            {isHost ? (
              <>
                <button className="btn-primary" onClick={emitPlay} style={{ padding: '8px 20px' }}>▶ Play</button>
                <button className="btn-ghost" onClick={emitPause} style={{ padding: '8px 20px' }}>⏸ Pause</button>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: '8px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Seek:</span>
                  <input
                    type="number" min="0" step="1" defaultValue={0}
                    style={{ width: '70px', padding: '6px 8px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '6px', color: 'var(--text-primary)', fontSize: '13px' }}
                    onKeyDown={(e) => { if (e.key === 'Enter') emitSeek(Number((e.target as HTMLInputElement).value)); }}
                    placeholder="secs"
                  />
                </div>
                <div style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--text-muted)' }}>
                  👑 You control playback for everyone
                </div>
              </>
            ) : (
              <div style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>
                Host controls playback — you&apos;re synced automatically
              </div>
            )}
          </div>
        </div>

        {/* Chat sidebar */}
        <div style={{
          width: '320px', display: 'flex', flexDirection: 'column',
          borderLeft: '1px solid var(--border)', background: 'rgba(0,0,0,0.2)',
        }}>
          {/* Participants */}
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', marginBottom: '8px' }}>
              Participants ({participants.length})
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {participants.map((uid) => (
                <div key={uid} style={{
                  display: 'flex', alignItems: 'center', gap: '5px',
                  padding: '3px 8px', background: uid === userId ? 'rgba(108,99,255,0.15)' : 'var(--bg-card)',
                  border: `1px solid ${uid === userId ? 'rgba(108,99,255,0.4)' : 'var(--border)'}`,
                  borderRadius: '100px', fontSize: '11px', color: 'var(--text-secondary)',
                }}>
                  <span style={{ width: '6px', height: '6px', background: 'var(--success)', borderRadius: '50%' }} />
                  {uid === hostId ? '👑 ' : ''}{uid === userId ? 'You' : uid.slice(0, 8)}
                </div>
              ))}
            </div>
          </div>

          {/* Chat messages */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px 16px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {messages.length === 0 && (
              <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '13px', marginTop: '20px' }}>
                Chat is empty. Say hello! 👋
              </div>
            )}
            {messages.map((msg, i) => (
              <div key={i} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '11px', fontWeight: 600, color: msg.userId === hostId ? '#a855f7' : msg.userId === userId ? 'var(--accent)' : 'var(--text-secondary)' }}>
                    {msg.userId === hostId ? '👑 ' : ''}{msg.userId === userId ? 'You' : msg.userId.slice(0, 8)}
                  </span>
                  <span style={{ fontSize: '10px', color: 'var(--text-muted)' }}>
                    {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text-primary)', lineHeight: 1.4, wordBreak: 'break-word' }}>
                  {msg.text}
                </p>
              </div>
            ))}
            <div ref={chatEndRef} />
          </div>

          {/* Chat input */}
          <form onSubmit={sendChat} style={{
            padding: '12px', borderTop: '1px solid var(--border)',
            display: 'flex', gap: '8px', flexShrink: 0,
          }}>
            <input
              className="input-field"
              placeholder="Say something..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              style={{ flex: 1, padding: '8px 12px', fontSize: '13px' }}
              maxLength={500}
            />
            <button className="btn-primary" type="submit" style={{ padding: '8px 14px', fontSize: '13px' }}>
              ↑
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
