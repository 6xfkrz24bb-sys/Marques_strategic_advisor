import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
export const catalog: Record<string,string> = {
 estoque:'Raio-X de Estoque', 'fluxo-de-caixa':'Fluxo de Caixa', dre:'DRE Gerencial', precos:'Formação de Preço', fornecedores:'Gestão de Fornecedores'
};
export const cents = 7990;
export const origin = 'https://www.marquesadvisors.com.br';
export const skuOK=(s:string)=>Object.hasOwn(catalog,s);
export const uuid=(s:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(s);
export const digest=(s:string|Uint8Array)=>createHash('sha256').update(s).digest('hex');
export function signature(id:string, rid:string, raw:string, secret:string) {
 const parts=Object.fromEntries(raw.split(',').map(t=>t.trim().split('=')));
 if(!secret||!rid||!/^\d+$/.test(id)||!/^\d{10,13}$/.test(parts.ts||'')||!/^([0-9a-f]{64})$/i.test(parts.v1||''))return false;
 const expected=createHmac('sha256',secret).update('id:'+id+';request-id:'+rid+';ts:'+parts.ts+';').digest();
 return timingSafeEqual(expected,Buffer.from(parts.v1,'hex'));
}
export function authorized(p:any,order:any,account:string) {
 return !!account && p.live_mode===true && String(p.collector_id)===account && p.external_reference===order.id &&
 p.status==='approved' && p.currency_id==='BRL' && p.transaction_amount===cents/100 && order.amount===cents &&
 !Number(p.transaction_amount_refunded||0) && p.metadata?.mce_sku===order.sku && skuOK(order.sku);
}