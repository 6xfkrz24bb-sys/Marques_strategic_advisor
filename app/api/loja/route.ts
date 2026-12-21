import { NextRequest, NextResponse } from 'next/server';
import { randomUUID } from 'node:crypto';
import { createAdminClient } from '@/lib/supabase/admin';
import { skuOK, catalog, cents, digest, authorized, signature, uuid, origin } from '@/lib/shop';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const token=process.env.MERCADOPAGO_ACCESS_TOKEN||'';
const secret=process.env.MERCADOPAGO_WEBHOOK_SECRET||'';
const account=process.env.MCE_MP_COLLECTOR_ID||'';
const configured=!!(token && secret && /^\d+$/.test(account));
const enabled=configured && process.env.MCE_SHOP_ENABLED==='true';
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const denied=()=>reply({error:'Pedido indisponível.'},403);
const fail=()=>reply({error:'Serviço temporariamente indisponível.'},503);
async function mp(path:string,payload?:object) {
 const res=await fetch('https://api.mercadopago.com'+path,{method:payload?'POST':'GET',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:payload?JSON.stringify(payload):undefined,cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)});
 if(!res.ok)throw Error('provider');
 return res.json();
}
async function reconcile(id:string) {
 if(!configured||!/^\d{1,30}$/.test(id))return false;
 const p=await mp('/v1/payments/'+id);
 if(String(p.id)!==id||!uuid(p.external_reference||'')||String(p.collector_id)!==account||!p.live_mode)return false;
 const table=createAdminClient().from('mce_shop_orders');
 const {data:order,error}=await table.select('*').eq('id',p.external_reference).maybeSingle();
 if(error)throw error;
 if(!order || (order.payment_id && order.payment_id!==id))return false;
 const valid=authorized(p,order,account);
 if(!valid && !order.payment_id)return false;
 const update=table.update({payment_id:id,status:valid?'paid':'blocked',paid_at:order.paid_at||(valid?new Date().toISOString():null)}).eq('id',order.id);
 const result=await (order.payment_id?update.eq('payment_id',id):update.is('payment_id',null));
 if(result.error)throw result.error;
 return valid;
}
export async function POST(req:NextRequest) {
 try {
 const params=req.nextUrl.searchParams;
 if(params.get('action')==='webhook'){
 const id=params.get('data.id')||'';
 if(!signature(id,req.headers.get('x-request-id')||'',req.headers.get('x-signature')||'',secret))return denied();
 if(params.get('type')==='payment')await reconcile(id);
 return reply({ok:true});
 }
 if(!enabled)return fail();
 if(req.headers.get('origin')!==origin)return denied();
 const sku=params.get('sku')||'';
 if(!skuOK(sku))return denied();
 const db=createAdminClient();
 const file=await db.from('mce_shop_files').select('sku').eq('sku',sku).maybeSingle();
 if(!file.data)return fail();
 const session=randomUUID(),id=randomUUID();
 const {error}=await db.from('mce_shop_orders').insert({id,sku,amount:cents,session_hash:digest(session)});
 if(error)return fail();
 const back=origin+'/compra.html?pedido='+id;
 const pref=await mp('/checkout/preferences',{
 items:[{id:sku,title:'MCE • '+catalog[sku]+' — Excel completo',quantity:1,currency_id:'BRL',unit_price:cents/100}],
 metadata:{mce_sku:sku},external_reference:id,back_urls:{success:back,pending:back,failure:back},
 auto_return:'approved',notification_url:origin+'/api/loja?action=webhook&source_news=webhooks'});
 const link=new URL(pref.init_point);
 if(link.protocol!=='https:'||!['www.mercadopago.com.br','www.mercadopago.com'].includes(link.hostname)||String(pref.collector_id)!==account)return fail();
 const res=reply({url:link.href,id});
 res.cookies.set('mce_'+id,session,{httpOnly:true,secure:true,sameSite:'lax',path:'/api/loja',maxAge:604800});
 return res;
 }catch{return fail()}
}
export async function GET(req:NextRequest) {
 try {
 const q=req.nextUrl.searchParams,id=q.get('pedido')||'',db=createAdminClient();
 if(!id){
 const {data,error}=await db.from('mce_shop_files').select('sku');
 if(error)return fail();
 return reply({enabled:enabled&&data.length===5,available:data.length});
 }
 if(!configured||!uuid(id))return denied();
 const key=req.cookies.get('mce_'+id)?.value||'';
 if(!uuid(key))return denied();
 const lookup=()=>db.from('mce_shop_orders').select('*').eq('id',id).eq('session_hash',digest(key)).maybeSingle();
 let {data:order}=await lookup();
 if(!order)return denied();
 const candidate=q.get('payment_id')||'';
 if(!order.payment_id && candidate && /^\d{1,30}$/.test(candidate)){
 await reconcile(candidate);order=(await lookup()).data;
 }
 if(!order)return denied();
 if(!q.has('download'))return reply({status:order.status,title:catalog[order.sku]});
 if(!order.payment_id||order.status!=='paid')return denied();
 const payment=await mp('/v1/payments/'+order.payment_id);
 if(String(payment.id)!==order.payment_id||!authorized(payment,order,account))return denied();
 const {data:file}=await db.from('mce_shop_files').select('content,digest').eq('sku',order.sku).single();
 if(!file)return fail();
 const bytes=Buffer.from(file.content,'base64');
 if(digest(bytes)!==file.digest)return fail();
 return new Response(Uint8Array.from(bytes),{headers:{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="MCE_'+order.sku+'_Completo.xlsx"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 }catch{return fail()}
}