import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { GoogleTag } from '@/components/GoogleTag';
import './globals.css';

export const metadata: Metadata = {
  title: 'Marques Consultoria Estratégica',
  description: 'Consultoria em gestão, finanças, operações, suprimentos e logística para pequenas e médias empresas.',
  applicationName: 'Marques Consultoria Estratégica',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: '/icons/marques-icon.svg',
    shortcut: '/icons/marques-icon.svg',
    apple: [{ url: '/icons/mca-growth-180.png', sizes: '180x180', type: 'image/png' }]
  },
  appleWebApp: {
    capable: true,
    title: 'MCA',
    statusBarStyle: 'black-translucent'
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#0C1220'
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="font-sans antialiased">
        <GoogleTag />
        {children}
      </body>
    </html>
  );
}
