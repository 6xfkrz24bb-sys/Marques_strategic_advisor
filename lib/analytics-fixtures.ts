/* Synthetic responses for the explicitly enabled Vercel preview only.
 * Production never enters these branches. No database, mail, payment or provider I/O.
 */
export const fixtureSkus = ['estoque','fluxo-de-caixa','dre','precos','fornecedores'] as const;
const leadEmails = ['mce-contato@example.test','mce-estoque@example.test','mce-diagnostico@example.test'];
// Explicitly isolated local tests never fall through to live services.
export function isolatedAnalyticsEnvironment(env: NodeJS.ProcessEnv = process.env) {
  return env.VERCEL_ENV === 'preview' ||
    (env.VERCEL_ENV !== 'production' && env.MCE_ANALYTICS_LOCAL_ISOLATION === 'true');
}
const isolatedApiMethods: Record<string, string> = {
  '/api/analytics/config': 'GET',
  '/api/analytics/test-checkout': 'GET',
  '/api/demo-estoque': 'GET',
  '/api/kiwify': 'GET',
  '/api/radar/pdf': 'POST',
  '/api/contact': 'POST',
  '/api/leads': 'POST'
};
// Only public, read-only assets and synthetic handlers are reachable in preview.
export function blockedIsolatedApi(pathname: string, method: string, env: NodeJS.ProcessEnv = process.env) {
  if (!isolatedAnalyticsEnvironment(env) || !pathname.startsWith('/api/')) return false;
  const path = pathname.replace(/\/+$/, '');
  return isolatedApiMethods[path] !== method;
}
export function analyticsFixturePreview(env: NodeJS.ProcessEnv = process.env) {
  return isolatedAnalyticsEnvironment(env) && env.MCE_ANALYTICS_TEST_ENABLED === 'true' &&
    /^G-[A-Z0-9]{5,20}$/.test(env.MCE_GA4_TEST_MEASUREMENT_ID || '') &&
    env.MCE_GA4_TEST_MEASUREMENT_ID !== env.NEXT_PUBLIC_GA4_MEASUREMENT_ID;
}
const fixtureHeaders = {'Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-MCE-Test-Fixture':'true'};
export function previewLeadResponse(email: string, key: string, env: NodeJS.ProcessEnv = process.env): Response | null {
  if (!isolatedAnalyticsEnvironment(env)) return null;
  if (!analyticsFixturePreview(env)) return Response.json({ok:false,error:'Cadastro indisponível no preview.'},{status:503,headers:fixtureHeaders});
  if (!leadEmails.includes(email) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(key)) return Response.json({ok:false,error:'Homologação: use apenas o endereço fictício autorizado.'},{status:400,headers:fixtureHeaders});
  // Reusing the idempotency key is deterministic, but stores nothing and never notifies anyone.
  return Response.json({ok:true,id:key,notificationStatus:'pending',emailSent:false},{headers:fixtureHeaders});
}
export function radarFixtureMode(email: string, env: NodeJS.ProcessEnv = process.env): 'live'|'blocked'|'new'|'returning' {
  if (!isolatedAnalyticsEnvironment(env)) return 'live';
  if (!analyticsFixturePreview(env)) return 'blocked';
  if (email === 'mce-radar-novo@example.test') return 'new';
  if (email === 'mce-radar-recorrente@example.test') return 'returning';
  return 'blocked';
}
export function fixtureCheckoutPath(sku: string) {
  return '/api/analytics/test-checkout?tool=' + sku;
}
export function fixtureOffers(env: NodeJS.ProcessEnv = process.env) {
  if (!analyticsFixturePreview(env)) return {};
  return {test_mode:true,...Object.fromEntries(fixtureSkus.map(sku=>[sku,fixtureCheckoutPath(sku)]))};
}
export function fixtureCheckoutResponse(request: Request, env: NodeJS.ProcessEnv = process.env) {
  const sku = new URL(request.url).searchParams.get('tool');
  if (!analyticsFixturePreview(env) || !fixtureSkus.some(item=>item === sku)) return new Response(null,{status:404,headers:fixtureHeaders});
  return new Response('MCE — HOMOLOGAÇÃO | Checkout simulado. Ferramenta: ' + sku + '. Não há cobrança, pedido ou solicitação à Kiwify.',{headers:{...fixtureHeaders,'Content-Type':'text/plain; charset=utf-8'}});
}
