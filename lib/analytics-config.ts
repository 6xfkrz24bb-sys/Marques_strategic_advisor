// Only the production hostname can receive production analytics.
// Preview/local tracking uses a separate opt-in ID and never sends Google Ads.
export function analyticsConfig(url: URL, env: NodeJS.ProcessEnv = process.env) {
  const production = env.VERCEL_ENV === 'production' &&
    url.protocol === 'https:' && url.hostname === 'www.marquesadvisors.com.br';
  const preview = !production && env.VERCEL_ENV !== 'production' && env.MCE_ANALYTICS_TEST_ENABLED === 'true';
  const candidate = production && env.MCE_ANALYTICS_ENABLED === 'true'
    ? env.NEXT_PUBLIC_GA4_MEASUREMENT_ID
    : preview ? env.MCE_GA4_TEST_MEASUREMENT_ID : '';
  const gaId = candidate && /^G-[A-Z0-9]{5,20}$/.test(candidate) &&
    (!preview || candidate !== env.NEXT_PUBLIC_GA4_MEASUREMENT_ID) ? candidate : '';
  const adsId = production && env.MCE_ANALYTICS_ENABLED === 'true' && env.MCE_ANALYTICS_ADS_ENABLED === 'true'
    ? 'AW-18130712066' : '';
  return { gaId, adsId, debug: preview, purchaseAttribution: Boolean(
    production && gaId && env.MCE_KIWIFY_ANALYTICS_ENABLED === 'true' && env.MCE_GA4_PURCHASES_ENABLED === 'true' && env.GA4_API_SECRET
  ) };
}
