import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export const skuNames = {
  estoque:'Raio-X de Estoque', 'fluxo-de-caixa':'Fluxo de Caixa', dre:'DRE Gerencial',
  precos:'Formação de Preço', fornecedores:'Gestão de Fornecedores'
} as const;
export type Sku = keyof typeof skuNames;
export const isSku = (v:unknown): v is Sku => typeof v === 'string' && Object.hasOwn(skuNames,v);
export const isUuid = (v:unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const isClientId = (v:unknown): v is string => typeof v === 'string' && /^\d{1,20}\.\d{1,20}$/.test(v);
export const hash = (v:string) => createHash('sha256').update(v).digest('hex');

export async function readBoundedBody(request:Request, max:number) {
  if (Number(request.headers.get('content-length')) > max || !request.body) throw Error('body');
  const reader = request.body.getReader(), parts:Uint8Array[] = [];
  let size = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) { await reader.cancel(); throw Error('size'); }
    parts.push(value);
  }
  return Buffer.concat(parts);
}
export function validSignature(raw:Uint8Array, signature:string, token:string) {
  if (token.length < 24 || !/^[a-f0-9]{40}$/.test(signature)) return false;
  return timingSafeEqual(createHmac('sha1',token).update(raw).digest(),Buffer.from(signature,'hex'));
}

export function parseProductMap(value:string | undefined): Record<string,Sku> {
  const map:Record<string,Sku> = Object.create(null);
  let data:Record<string,string>;
  try {data=JSON.parse(value || '{}');} catch {throw Error('product map');}
  if (!data || Array.isArray(data) || typeof data!=='object') throw Error('product map');
  for (const sku of Object.keys(skuNames)) {
    const id = data[sku];
    if (!isSku(sku) || !isUuid(id) || Object.hasOwn(map,id.toLowerCase())) throw Error('product map');
    map[id.toLowerCase()] = sku;
  }
  return map;
}

const eventTypes = ['order_approved','order_refunded','chargeback'];
export function eventOrder(payload:unknown) {
  const p = payload as Record<string,unknown> | null;
  return p && isUuid(p.order_id) && typeof p.webhook_event_type==='string' &&
    eventTypes.includes(p.webhook_event_type) ? p.order_id.toLowerCase() : null;
}

type Sale = { id:string; sku:Sku; status:'paid'|'refunded'|'chargedback'; approved_at:string; updated_at:string; reversed_at:string|null; base_cents:number; charge_cents:number; checkout_token:string|null };
const date = (v:unknown) => typeof v==='string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null;
const cents = (v:unknown): v is number => typeof v==='number' && Number.isSafeInteger(v) && v>0 && v<=100_000_000;

export function normalizeSale(raw:any, orderId:string, productMap:Record<string,Sku>): Sale | null {
  if (!raw || typeof raw.id!=='string' || raw.id.toLowerCase()!==orderId ||
      raw.type!=='product' || raw.sale_type!=='producer') throw Error('invalid sale');
  const sku = typeof raw.product?.id==='string' ? productMap[raw.product.id.toLowerCase()] : undefined;
  if (!sku) return null; // No sales from other products/accounts in this ledger.
  if (!['paid','refunded','chargedback'].includes(raw.status)) throw Error('not settled');
  const approved_at = date(raw.approved_date), updated_at = date(raw.updated_at);
  const reversed_at = raw.status==='paid'?null:date(raw.refunded_at) || updated_at;
  if (!approved_at || !updated_at || Date.parse(updated_at)<Date.parse(approved_at) ||
      (reversed_at && Date.parse(reversed_at)<Date.parse(approved_at))) throw Error('invalid dates');
  const p = raw.payment;
  if (p?.charge_currency!=='BRL' || p.product_base_currency!=='BRL' ||
      !cents(p.product_base_price) || !cents(p.charge_amount)) throw Error('invalid amounts');
  // The API, not the signed notification or advertised R$79.90, supplies financial values.
  return {id:orderId, sku, status:raw.status, approved_at, updated_at, reversed_at,
    base_cents:p.product_base_price, charge_cents:p.charge_amount,
    checkout_token:isUuid(raw.tracking?.sck)?raw.tracking.sck.toLowerCase():null};
}

let cached:{token:string,until:number,key:string}|null = null;
export async function fetchKiwifySale(id:string, env:NodeJS.ProcessEnv=process.env, transport:typeof fetch=fetch) {
  if (!isUuid(id) || !env.KIWIFY_CLIENT_ID || !env.KIWIFY_CLIENT_SECRET || !env.KIWIFY_ACCOUNT_ID) throw Error('kiwify configuration');
  const key = hash(env.KIWIFY_CLIENT_ID+':'+env.KIWIFY_ACCOUNT_ID);
  async function retrieveToken() {
    if (cached?.key===key && cached.until>Date.now()) return cached.token;
    const response = await transport('https://public-api.kiwify.com/v1/oauth/token', {
      method:'POST', headers:{'Content-Type':'application/x-www-form-urlencoded'},
      body:new URLSearchParams({client_id:env.KIWIFY_CLIENT_ID!,client_secret:env.KIWIFY_CLIENT_SECRET!}),
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
    });
    if (!response.ok) throw Error('oauth');
    const d=await response.json();
    if (typeof d.access_token!=='string' || !d.access_token || !Number.isFinite(d.expires_in) || d.expires_in<=0) throw Error('oauth');
    cached={token:d.access_token,until:Date.now()+Math.max(0,Math.min(d.expires_in,345600)-60)*1000,key};
    return cached.token;
  }
  async function lookup() {
    return transport('https://public-api.kiwify.com/v1/sales/'+id, {
      headers:{Authorization:'Bearer '+await retrieveToken(),'x-kiwify-account-id':env.KIWIFY_ACCOUNT_ID!},
      cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
    });
  }
  let response=await lookup();
  if (response.status===401) {cached=null;response=await lookup();}
  if (response.status===404) return null;
  if (!response.ok) throw Error('sale lookup');
  return response.json();
}

export function measurementPayload(event:'purchase'|'refund', claim:any) {
  if (!isUuid(claim.order_id) || !isSku(claim.sku) || !isClientId(claim.client_id) || !cents(claim.base_cents)) throw Error('bad claim');
  const sku = claim.sku as Sku;
  return {client_id:claim.client_id, consent:{ad_user_data:'DENIED',ad_personalization:'DENIED'}, events:[{
    name:event,params:{
      transaction_id:'mce-kiwify-'+hash(claim.order_id).slice(0,32), tool_id:sku, currency:'BRL',
      value:claim.base_cents/100, items:[{item_id:sku,item_name:skuNames[sku],price:claim.base_cents/100,quantity:1}]
    }
  }]};
}
