import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PulseRoom — Watch Together',
  description: 'Synchronized real-time YouTube watch rooms with live chat.',
};

import AuthProvider from '@/components/AuthProvider';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>
        <div className="aurora-bg" />
        <div style={{ position: 'relative', zIndex: 1, minHeight: '100vh' }}>
          <AuthProvider>
            {children}
          </AuthProvider>
        </div>
      </body>
    </html>
  );
}
