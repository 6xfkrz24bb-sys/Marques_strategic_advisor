import Script from 'next/script';

export function GoogleTag() {
  // First-party code only. It loads Google destinations only after consent.
  return <Script id="mce-analytics" src="/mce-analytics.js" strategy="afterInteractive" />;
}
