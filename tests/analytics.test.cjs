const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createHmac}=require('node:crypto');
const fs=require('node:fs');
const {analyticsConfig}=require('../lib/analytics-config.ts');
const {validSignature,eventOrder,parseProductMap,normalizeSale,measurementPayload,fetchKiwifySale,readBoundedBody}=require('../lib/kiwify-analytics.ts');
const {reportDates}=require('../lib/analytics-report.ts');
const host=new URL('https://www.marquesadvisors.com.br/');
const testEnv={VERCEL_ENV:'production',MCE_ANALYTICS_ENABLED:'true',NEXT_PUBLIC_GA4_MEASUREMENT_ID:'G-ABCDE12345',MCE_ANALYTICS_ADS_ENABLED:'true'};
const productIds=['estoque','fluxo-de-caixa','dre','precos','fornecedores'].map((sku,i)=>[sku,'12345678-1234-4234-8234-12345678900'+i]);
const mapping=parseProductMap(JSON.stringify(Object.fromEntries(productIds)));
const order='12345678-1234-4234-8234-123456789999';
const checkout='12345678-1234-4234-8234-123456789888';
const sale={id:order,type:'product',sale_type:'producer',product:{id:productIds[0][1]},status:'paid',approved_date:'2026-12-22T12:30:00Z',updated_at:'2026-12-22T12:31:00Z',payment:{charge_currency:'BRL',product_base_currency:'BRL',product_base_price:6490,charge_amount:6790},tracking:{sck:checkout},customer:{name:'Nome fictício',email:'pii@example.test',cpf:'12345678901'}};
test('GA4 disabled by default and preview never inherits production destination',()=>{
 assert.equal(analyticsConfig(host,{}).gaId,'');
 assert.equal(analyticsConfig(host,testEnv).gaId,'G-ABCDE12345');
 const preview=analyticsConfig(new URL('https://preview.vercel.app'),{...testEnv,VERCEL_ENV:'preview',MCE_ANALYTICS_TEST_ENABLED:'true',MCE_GA4_TEST_MEASUREMENT_ID:'G-TEST12345',GA4_API_SECRET:'fake',MCE_GA4_PURCHASES_ENABLED:'true'});
 assert.deepEqual(preview,{gaId:'G-TEST12345',adsId:'',debug:true,purchaseAttribution:false});
 assert.equal(analyticsConfig(new URL('https://evil.example'),testEnv).gaId,'');
 assert.equal(analyticsConfig(host,testEnv).purchaseAttribution,false);
});
test('Kiwify raw HMAC, tampering and wrong token',()=>{
 const secret='only-for-offline-test-32-characters';
 const raw=Buffer.from(JSON.stringify({order_id:order,webhook_event_type:'order_approved'}));
 const sig=createHmac('sha1',secret).update(raw).digest('hex');
 assert.equal(validSignature(raw,sig,secret),true);
 assert.equal(validSignature(Buffer.concat([raw,Buffer.from(' ')]),sig,secret),false);
 assert.equal(validSignature(raw,sig,'different-only-for-offline-32-characters'),false);
 assert.equal(validSignature(raw,'invalid',secret),false);
 assert.equal(validSignature(raw,sig,''),false);
});
test('only approved, refund and chargeback trigger reconciliation',()=>{
 assert.equal(eventOrder({order_id:order,webhook_event_type:'order_approved'}),order);
 assert.equal(eventOrder({order_id:order,webhook_event_type:'order_refunded'}),order);
 assert.equal(eventOrder({order_id:order,webhook_event_type:'chargeback'}),order);
 for(const event of ['pix_created','order_rejected','checkout_click','purchase'])assert.equal(eventOrder({order_id:order,webhook_event_type:event}),null);
});
test('sale must match authenticated provider data and actual SKU, currency and paid status',()=>{
 const normalized=normalizeSale(sale,order,mapping);
 assert.equal(normalized.sku,'estoque');assert.equal(normalized.charge_cents,6790);assert.equal(normalized.base_cents,6490);
 assert.equal(normalized.checkout_token,checkout);
 assert.doesNotMatch(JSON.stringify(normalized),/pii@example|customer|cpf/);
 assert.equal(normalizeSale({...sale,product:{id:'unmapped'}},order,mapping),null);
 for(const invalid of [{...sale,status:'waiting_payment'},{...sale,sale_type:'affiliate'},{...sale,payment:{...sale.payment,charge_currency:'USD'}},{...sale,payment:{...sale.payment,charge_amount:0}}])assert.throws(()=>normalizeSale(invalid,order,mapping));
 assert.throws(()=>normalizeSale(sale,checkout,mapping));
 assert.throws(()=>parseProductMap('{}'));
 assert.equal(normalizeSale({...sale,status:'refunded',refunded_at:'2026-12-22T12:32:00Z',updated_at:'2026-12-22T12:32:00Z'},order,mapping).status,'refunded');
 assert.equal(normalizeSale({...sale,status:'chargedback',tracking:{sck:'email@example.test'}},order,mapping).checkout_token,null);
});
test('Measurement Protocol payload expresses only verified amount/item, anonymous consented client and stable transaction',()=>{
 const claim={order_id:order,sku:'estoque',base_cents:6490,client_id:'1234.5678',email:'pii@example.test'};
 const p=measurementPayload('purchase',claim),r=measurementPayload('refund',claim);
 assert.equal(p.events[0].params.value,64.9);assert.equal(p.events[0].params.transaction_id,r.events[0].params.transaction_id);
 assert.equal(p.events[0].params.items[0].item_id,'estoque');
 assert.equal(p.consent.ad_personalization,'DENIED');assert.doesNotMatch(JSON.stringify(p),/pii@example/);
 assert.throws(()=>measurementPayload('purchase',{...claim,client_id:'pii@example.test'}));
});
test('Kiwify lookup uses authenticated fixed host and returns only test fixture (no real network)',async()=>{
 const calls=[];
 const result=await fetchKiwifySale(order,{KIWIFY_CLIENT_ID:'test-id',KIWIFY_CLIENT_SECRET:'test-secret',KIWIFY_ACCOUNT_ID:'test-account'},async(url,options)=>{
  calls.push([url,options]);
  return new Response(JSON.stringify(url.endsWith('/oauth/token')?{access_token:'fake-access',expires_in:3600}:sale),{status:200});
 });
 assert.equal(result.id,order);assert.equal(calls.length,2);
 assert.equal(calls[1][0],'https://public-api.kiwify.com/v1/sales/'+order);
 assert.equal(calls[1][1].headers.Authorization,'Bearer fake-access');
});
test('limits webhook request body',async()=>{
 await assert.rejects(()=>readBoundedBody(new Request('https://example.test',{method:'POST',body:'x'.repeat(40)}),20));
 assert.equal((await readBoundedBody(new Request('https://example.test',{method:'POST',body:'{}'}),20)).toString(),'{}');
});
test('dashboard periods are Fortaleza calendar days',()=>{
 assert.deepEqual(reportDates(7,new Date('2026-12-23T01:00:00Z')),{start:'2026-12-16',end:'2026-12-22',from:'2026-12-16T03:00:00.000Z',until:'2026-12-23T03:00:00.000Z'});
});
test('migration has protected tables and atomic claim instead of storing customer data',()=>{
 const sql=fs.readFileSync('supabase/migrations/202612220001_mce_analytics.sql','utf8');
 assert.match(sql,/for update/i);assert.match(sql,/enable row level security/i);
 assert.match(sql,/revoke execute[^;]+from public,anon,authenticated/i);assert.match(sql,/expires_at<=now\(\)/i);
 assert.doesNotMatch(sql,/\b(email|cpf|customer)\b/i);
});
