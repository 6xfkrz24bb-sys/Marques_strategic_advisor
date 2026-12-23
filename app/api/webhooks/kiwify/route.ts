import { createAdminClient } from '@/lib/supabase/admin';
import { analyticsConfig } from '@/lib/analytics-config';
import { eventOrder, fetchKiwifySale, measurementPayload, normalizeSale, parseProductMap, readBoundedBody, validSignature } from '@/lib/kiwify-analytics';

export const runtime='nodejs';
export const dynamic='force-dynamic';
const result=(status:number)=>new Response(null,{status,headers:{'Cache-Control':'no-store'}});
type Database=ReturnType<typeof createAdminClient>;

async function deliver(db:Database, orderId:string, event:'purchase'|'refund', gaId:string, secret:string) {
  const {data:claim,error}=await db.rpc('mce_claim_ga_event',{p_order_id:orderId,p_event:event,p_ga_id:gaId}).maybeSingle();
  if (error) throw Error('claim');
  if (!claim) return;
  let delivery='uncertain';
  try {
    const url=new URL('https://www.google-analytics.com/mp/collect');
    url.searchParams.set('measurement_id',gaId);url.searchParams.set('api_secret',secret);
    const response=await fetch(url,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(measurementPayload(event,claim)),
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(6000)
    });
    // 2xx acknowledges HTTP transport, not eventual ingestion. Debug validation before activation is mandatory.
    if (response.ok) delivery='sent';
  } catch { /* Ambiguous delivery: do not resend blindly. */ }
  const {error:resolved}=await db.rpc('mce_resolve_ga_event',{p_order_id:orderId,p_event:event,p_result:delivery});
  if (resolved) throw Error('resolve');
}

export async function POST(request:Request) {
  // Never query the real store from Preview or local environments.
  const url=new URL(request.url);
  if (process.env.VERCEL_ENV!=='production' || url.hostname!=='www.marquesadvisors.com.br' ||
      process.env.MCE_KIWIFY_ANALYTICS_ENABLED!=='true') return result(503);
  const secret=process.env.KIWIFY_WEBHOOK_TOKEN || '';
  if (secret.length<24) return result(503);
  if (!request.headers.get('content-type')?.startsWith('application/json')) return result(415);
  let raw:Buffer;
  try {raw=await readBoundedBody(request,256_000);} catch {return result(413);}
  if (!validSignature(raw,url.searchParams.get('signature') || '',secret)) return result(401);
  let id:string|null;
  try {id=eventOrder(JSON.parse(raw.toString('utf8')));} catch {return result(400);}
  if (!id) return result(204);
  try {
    const map=parseProductMap(process.env.KIWIFY_PRODUCT_MAP);
    const verified=await fetchKiwifySale(id);
    // Kiwify's test webhook carries a fictitious ID; it cannot create a sale.
    if (!verified) return result(404);
    const sale=normalizeSale(verified,id,map);
    if (!sale) return result(204);
    const db=createAdminClient();
    const {error}=await db.rpc('mce_reconcile_kiwify_sale',{p_sale:sale});
    if (error) throw Error('reconciliation');
    const config=analyticsConfig(url);
    if (config.purchaseAttribution && process.env.GA4_API_SECRET) {
      await deliver(db,id,'purchase',config.gaId,process.env.GA4_API_SECRET);
      await deliver(db,id,'refund',config.gaId,process.env.GA4_API_SECRET);
    }
    return result(204);
  } catch {return result(503);}
}
