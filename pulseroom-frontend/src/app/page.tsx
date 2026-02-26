'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

export default function HomePage() {
  const router = useRouter();
  const { user, logout } = useAuthStore();
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const [joinUrl, setJoinUrl] = useState('');

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.post('/rooms', { youtubeUrl: url });
      router.push(`/room/${res.data.id}`);
    } catch (err: any) {
      const msg = err.response?.data?.message;
      if (err.response?.status === 401) {
        router.push('/login');
      } else {
        setError(Array.isArray(msg) ? msg[0] : msg || 'Failed to create room');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinUrl) return;

    try {
      // If user pasted full url: http://localhost:3001/room/abc
      if (joinUrl.includes('/room/')) {
        const urlObj = new URL(joinUrl);
        router.push(urlObj.pathname);
      } else {
        // Fallback: assume they just pasted the room ID
        router.push(`/room/${joinUrl}`);
      }
    } catch {
      router.push(`/room/${joinUrl}`);
    }
  };

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      {/* Navbar */}
      <nav style={{
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '16px 32px', borderBottom: '1px solid var(--border)',
        background: 'rgba(0,0,0,0.2)', backdropFilter: 'blur(12px)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span style={{ fontSize: '22px' }}>🎬</span>
          <span style={{ fontWeight: 800, fontSize: '18px', letterSpacing: '-0.3px' }}>PulseRoom</span>
        </div>
        <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          {user ? (
            <>
              <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                {user.email}
              </span>
              <button 
                className="btn-ghost" 
                onClick={async () => { await logout(); router.push('/login'); }} 
                style={{ padding: '6px 14px', fontSize: '12px' }}
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link href="/login"><button className="btn-ghost">Sign In</button></Link>
              <Link href="/signup"><button className="btn-primary" style={{ padding: '8px 20px' }}>Get Started</button></Link>
            </>
          )}
        </div>
      </nav>

      {/* Hero */}
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '48px 24px', textAlign: 'center' }}>
        <div className="fade-in" style={{ maxWidth: '700px' }}>
          <div style={{
            display: 'inline-block', padding: '6px 16px', marginBottom: '24px',
            background: 'rgba(108,99,255,0.15)', border: '1px solid rgba(108,99,255,0.3)',
            borderRadius: '100px', fontSize: '13px', color: '#a78bfa', fontWeight: 500,
          }}>
            ⚡ Real-time synchronized playback
          </div>

          <h1 style={{ fontSize: 'clamp(40px, 8vw, 72px)', fontWeight: 800, lineHeight: 1.1, marginBottom: '20px', letterSpacing: '-1px' }}>
            Watch YouTube{' '}
            <span className="gradient-text">Together</span>
            <br />in Perfect Sync
          </h1>

          <p style={{ fontSize: '18px', color: 'var(--text-secondary)', maxWidth: '500px', margin: '0 auto 40px', lineHeight: 1.6 }}>
            Create a room, paste a YouTube link, and invite friends. Everyone watches in sync — drift-corrected, real-time.
          </p>

          {/* Room creator card */}
          <div className="glass" style={{ padding: '32px', maxWidth: '520px', margin: '0 auto 48px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '20px' }}>
              🚀 Start a Room
            </h2>

            {error && (
              <div style={{
                padding: '10px 14px', marginBottom: '16px',
                background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239,68,68,0.3)',
                borderRadius: '8px', color: '#ef4444', fontSize: '13px', textAlign: 'left',
              }}>
                {error}
              </div>
            )}

            <form onSubmit={handleCreateRoom} style={{ display: 'flex', gap: '12px', marginBottom: '24px' }}>
              <input
                className="input-field"
                type="url"
                placeholder="https://youtube.com/watch?v=..."
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                required
                style={{ flex: 1 }}
              />
              <button className="btn-primary" type="submit" disabled={loading} style={{ whiteSpace: 'nowrap', padding: '12px 20px' }}>
                {loading ? '...' : 'Create Room'}
              </button>
            </form>

            <div style={{ position: 'relative', textAlign: 'center', marginBottom: '24px' }}>
              <div style={{ position: 'absolute', top: '50%', left: 0, right: 0, height: '1px', background: 'var(--border)' }} />
              <span style={{ position: 'relative', background: 'var(--bg-card)', padding: '0 12px', fontSize: '13px', color: 'var(--text-muted)' }}>OR</span>
            </div>

            <h2 style={{ fontSize: '18px', fontWeight: 700, marginBottom: '20px' }}>
              🤝 Join a Room
            </h2>
            <form onSubmit={handleJoinRoom} style={{ display: 'flex', gap: '12px' }}>
              <input
                className="input-field"
                type="text"
                placeholder="Paste room Link or ID here..."
                value={joinUrl}
                onChange={(e) => setJoinUrl(e.target.value)}
                required
                style={{ flex: 1 }}
              />
              <button className="btn-ghost" type="submit" style={{ whiteSpace: 'nowrap', padding: '12px 20px', border: '1px solid var(--border)' }}>
                Join Room
              </button>
            </form>
          </div>

          {/* Feature pills */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', justifyContent: 'center' }}>
            {[
              { icon: '⚡', label: 'Real-time sync' },
              { icon: '🔄', label: 'Drift correction' },
              { icon: '💬', label: 'Live chat' },
              { icon: '👑', label: 'Host transfer' },
              { icon: '🔒', label: 'Secure rooms' },
            ].map(({ icon, label }) => (
              <div key={label} style={{
                display: 'flex', alignItems: 'center', gap: '6px',
                padding: '8px 16px', background: 'var(--bg-card)',
                border: '1px solid var(--border)', borderRadius: '100px',
                fontSize: '13px', color: 'var(--text-secondary)',
              }}>
                <span>{icon}</span><span>{label}</span>
              </div>
            ))}
          </div>
        </div>
      </main>
    </div>
  );
}
