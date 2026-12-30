import { NextResponse } from 'next/server';
import { analyticsConfig } from '@/lib/analytics-config';
import { createAdminClient } from '@/lib/supabase/admin';
import { isSku, isUuid, isClientId, hash, readBoundedBody } from '@/lib/kiwify-analytics';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
function sameOrigin(request:Request) {
  return request.headers.get('origin')===new URL(request.url).origin &&
    request.headers.get('sec-fetch-site')!=='cross-site' &&
    request.headers.get('content-type')?.startsWith('application/json');
}
export async function POST(request:Request) {
  const config=analyticsConfig(new URL(request.url));
  if (!config.purchaseAttribution) return reply({ok:false},503);
  if (!sameOrigin(request)) return reply({ok:false},403);
  try {
    const body=JSON.parse((await readBoundedBody(request,1024)).toString('utf8'));
    if (!isSku(body.tool_id) || !isUuid(body.consent_id) || !isClientId(body.client_id) ||
        !Number.isSafeInteger(body.consent_expires_at) || body.consent_expires_at<=Date.now() ||
        body.consent_expires_at>Date.now()+180*86400000+60_000) return reply({ok:false},400);
    const {data,error}=await createAdminClient().rpc('mce_register_checkout',{
      p_sku:body.tool_id,p_consent_hash:hash(body.consent_id),p_client_id:body.client_id,p_ga_id:config.gaId,p_consent_expires_at:new Date(body.consent_expires_at).toISOString()
    });
    if (error || !isUuid(data)) return reply({ok:false},503);
    return reply({token:data});
  } catch {return reply({ok:false},400);}
}
export async function DELETE(request:Request) {
  if (!sameOrigin(request)) return reply({ok:false},403);
  try {
    const body=JSON.parse((await readBoundedBody(request,512)).toString('utf8'));
    if (!isUuid(body.consent_id)) return reply({ok:false},400);
    // A revocation remains possible even after tracking is turned off.
    if (process.env.VERCEL_ENV!=='production' || new URL(request.url).hostname!=='www.marquesadvisors.com.br') return reply({ok:true});
    const {error}=await createAdminClient().rpc('mce_revoke_checkout',{p_consent_hash:hash(body.consent_id)});
    return error?reply({ok:false},503):reply({ok:true});
  } catch {return reply({ok:false},503);}
}
