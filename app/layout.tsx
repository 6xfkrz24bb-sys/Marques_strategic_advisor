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
    apple: '/icons/marques-icon.svg'
  },
  appleWebApp: {
    capable: true,
    title: 'Marques Consultoria',
    statusBarStyle: 'black-translucent'
  }
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  themeColor: '#020617'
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
