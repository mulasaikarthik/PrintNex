import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'PrintNex: print requests from a QR code', template: '%s · PrintNex' },
  description:
    'Customers scan your shop QR code, upload documents from their phone and choose print settings. You approve on your Windows PC and PrintNex prints.'
};

export const viewport: Viewport = { themeColor: '#163D79', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-IN" className={inter.variable}>
      <body className="min-h-dvh bg-canvas font-sans text-ink antialiased">{children}</body>
    </html>
  );
}
