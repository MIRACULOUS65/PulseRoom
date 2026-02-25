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
  const { accessToken } = useAuthStore();

  const socketRef = useRef<Socket | null>(null);
  const playerRef = useRef<any>(null);
  const playerReady = useRef(false);
  const syncInterval = useRef<NodeJS.Timeout | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [userId, setUserId] = useState<string>('');
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);

  const isHost = userId === hostId;

  // ─── Load YouTube IFrame API ─────────────────────────────────────────────
  useEffect(() => {
    if (!window.YT) {
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      document.head.appendChild(script);
    }
  }, []);

  const initPlayer = useCallback((vid: string) => {
    if (!window.YT || playerRef.current) return;
    playerRef.current = new window.YT.Player('yt-player', {
      videoId: vid,
      playerVars: { controls: 0, disablekb: 1, modestbranding: 1, rel: 0 },
      events: {
        onReady: () => { playerReady.current = true; },
      },
    });
  }, []);

  // ─── Main socket connection ──────────────────────────────────────────────
  useEffect(() => {
    reset();

    const bootstrap = async () => {
      // Get current user from server (try a protected call)
      try {
        const roomRes = await api.get(`/rooms/${roomId}`);
        const { videoId: vid, hostId: hId, isPlaying: playing, currentTime: ct, version: v } = roomRes.data;
        setRoomState({ roomId, videoId: vid, hostId: hId, isPlaying: playing, currentTime: ct, version: v });

        // Connect socket
        const socket = io(process.env.NEXT_PUBLIC_WS_URL || 'http://localhost:3000', {
          auth: { token: accessToken },
          withCredentials: true,
          transports: ['websocket'],
        });
        socketRef.current = socket;

        socket.on('connect', () => {
          setConnected(true);
          socket.emit('JOIN_ROOM', { roomId });
        });

        socket.on('disconnect', () => setConnected(false));

        socket.on('ROOM_STATE', (data) => {
          setRoomState({
            hostId: data.hostId,
            isPlaying: data.isPlaying,
            currentTime: data.currentTime,
            version: data.version,
            participants: data.participants || [],
          });
          // Sync player to canonical state
          if (playerReady.current && playerRef.current) {
            playerRef.current.seekTo(data.currentTime, true);
            if (data.isPlaying) playerRef.current.playVideo();
            else playerRef.current.pauseVideo();
          }
          if (!playerRef.current && vid) {
            window.onYouTubeIframeAPIReady = () => initPlayer(vid);
            if (window.YT?.Player) initPlayer(vid);
          }
        });

        socket.on('PLAYBACK_EVENT', (data) => {
          if (!playerReady.current || !playerRef.current) return;
          playerRef.current.seekTo(data.timestamp, true);
          if (data.type === 'PLAY') { playerRef.current.playVideo(); setRoomState({ isPlaying: true }); }
          if (data.type === 'PAUSE') { playerRef.current.pauseVideo(); setRoomState({ isPlaying: false }); }
          if (data.type === 'SEEK') { setRoomState({ currentTime: data.timestamp }); }
          setRoomState({ version: data.version });
        });

        socket.on('SYNC_CORRECTION', (data) => {
          if (!playerReady.current || !playerRef.current) return;
          setDriftCorrecting(true);
          playerRef.current.seekTo(data.currentTime, true);
          setTimeout(() => setDriftCorrecting(false), 2000);
        });

        socket.on('CHAT_BROADCAST', (msg) => addMessage(msg));

        socket.on('HOST_TRANSFER', (data) => setRoomState({ hostId: data.newHostId }));

        socket.on('PARTICIPANT_JOINED', (data) => addParticipant(data.userId));
        socket.on('PARTICIPANT_LEFT', (data) => removeParticipant(data.userId));

        socket.on('error', (err) => setError(err.message));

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
      socketRef.current?.disconnect();
      if (syncInterval.current) clearInterval(syncInterval.current);
      reset();
    };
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
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontWeight: 800, fontSize: '16px' }}>🎬 PulseRoom</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '100px', fontSize: '12px', color: 'var(--text-secondary)' }}>
            <div className="pulse-dot" style={{ background: connected ? 'var(--success)' : 'var(--error)' }} />
            {connected ? 'Connected' : 'Disconnected'}
          </div>
          {isDriftCorrecting && (
            <div style={{ padding: '4px 10px', background: 'rgba(168,85,247,0.15)', border: '1px solid rgba(168,85,247,0.3)', borderRadius: '100px', fontSize: '12px', color: '#a855f7' }}>
              ⟳ Syncing...
            </div>
          )}
          {isHost && (
            <div style={{ padding: '4px 10px', background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', borderRadius: '100px', fontSize: '12px', color: '#10b981' }}>
              👑 Host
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
          <div style={{ flex: 1, background: '#000', position: 'relative' }}>
            <div id="yt-player" style={{ width: '100%', height: '100%' }} />
            {!videoId && (
              <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', flexDirection: 'column', gap: '12px' }}>
                <span style={{ fontSize: '48px' }}>🎬</span>
                <p>Loading video...</p>
              </div>
            )}
          </div>

          {/* Playback controls */}
          <div style={{
            padding: '12px 20px', background: 'rgba(0,0,0,0.4)', backdropFilter: 'blur(12px)',
            borderTop: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: '12px',
          }}>
            {isHost ? (
              <>
                <button className="btn-primary" onClick={emitPlay} style={{ padding: '8px 20px' }}>▶ Play</button>
                <button className="btn-ghost" onClick={emitPause} style={{ padding: '8px 20px' }}>⏸ Pause</button>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginLeft: '8px' }}>
                  <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Seek:</span>
                  <input type="number" min="0" step="1" defaultValue={0}
                    style={{ width: '70px', padding: '6px 8px', background: 'var(--bg-card)', border: '1px solid var(--border)', borderRadius: '6px', color: 'var(--text-primary)', fontSize: '13px' }}
                    onKeyDown={(e) => { if (e.key === 'Enter') emitSeek(Number((e.target as HTMLInputElement).value)); }}
                    placeholder="secs"
                  />
                </div>
                <div style={{ marginLeft: 'auto', fontSize: '12px', color: 'var(--text-muted)' }}>Only hosts can control playback</div>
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
          <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--border)' }}>
            <p style={{ fontSize: '12px', color: 'var(--text-muted)', fontWeight: 600, letterSpacing: '0.5px', textTransform: 'uppercase', marginBottom: '8px' }}>
              Participants ({participants.length})
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
              {participants.map((uid) => (
                <div key={uid} style={{
                  display: 'flex', alignItems: 'center', gap: '5px',
                  padding: '3px 8px', background: 'var(--bg-card)', border: '1px solid var(--border)',
                  borderRadius: '100px', fontSize: '11px', color: 'var(--text-secondary)',
                }}>
                  <span style={{ width: '6px', height: '6px', background: 'var(--success)', borderRadius: '50%' }} />
                  {uid === hostId ? '👑 ' : ''}{uid.slice(0, 8)}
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
                  <span style={{ fontSize: '11px', fontWeight: 600, color: msg.userId === hostId ? '#a855f7' : 'var(--accent)' }}>
                    {msg.userId === hostId ? '👑 ' : ''}{msg.userId.slice(0, 8)}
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
            display: 'flex', gap: '8px',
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
