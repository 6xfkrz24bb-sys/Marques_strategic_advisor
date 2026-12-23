type Context = { view?: 'inicio' | 'areas' | 'diagnostico' | 'contato'; edition?: string; tool?: string };

declare global {
  interface Window {
    MCEAnalytics?: {
      page(context: Context): void;
      adsAllowed(): boolean;
      track(name: string, parameters?: Record<string, unknown>): boolean;
      checkout(url: string, sku: string): Promise<void>;
    };
  }
}

// Fail open for site functionality, not for tracking. No event buffering before consent.
export function trackAnalytics(name: string, parameters: Record<string, unknown> = {}) {
  try { return window.MCEAnalytics?.track(name, parameters) ?? false; } catch { return false; }
}
export function analyticsPage(context: Context) {
  try { window.MCEAnalytics?.page(context); } catch { /* Functional navigation must not depend on analytics. */ }
}
