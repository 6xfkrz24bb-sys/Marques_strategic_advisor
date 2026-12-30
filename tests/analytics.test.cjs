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

const {analyticsFixturePreview,previewLeadResponse,radarFixtureMode,fixtureOffers,fixtureCheckoutResponse}=require('../lib/analytics-fixtures.ts');
const fixtureEnv={VERCEL_ENV:'preview',MCE_ANALYTICS_TEST_ENABLED:'true',MCE_GA4_TEST_MEASUREMENT_ID:'G-TEST12345'};
test('fixtures fail closed outside the designated preview, including same production ID',()=>{
 assert.equal(analyticsFixturePreview(fixtureEnv),true);
 for(const env of [{}, {...fixtureEnv,VERCEL_ENV:'production'}, {...fixtureEnv,MCE_ANALYTICS_TEST_ENABLED:'false'}, {...fixtureEnv,NEXT_PUBLIC_GA4_MEASUREMENT_ID:'G-TEST12345'}]){
  assert.equal(analyticsFixturePreview(env),false);
  assert.deepEqual(fixtureOffers(env),{});
  assert.equal(fixtureCheckoutResponse(new Request('https://example.test/api/analytics/test-checkout?tool=dre'),env).status,404);
 }
 assert.equal(analyticsConfig(new URL('https://example.test'),{...fixtureEnv,NEXT_PUBLIC_GA4_MEASUREMENT_ID:'G-TEST12345'}).gaId,'');
});
test('only synthetic preview registration emails are accepted; no real database/email side effects',async()=>{
 for(const email of ['mce-contato@example.test','mce-estoque@example.test','mce-diagnostico@example.test']){
  const response=previewLeadResponse(email,order,fixtureEnv);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('X-MCE-Test-Fixture'),'true');
  assert.deepEqual(await response.json(),{ok:true,id:order,notificationStatus:'pending',emailSent:false});
 }
 assert.equal(previewLeadResponse('nonfixture@example.test',order,fixtureEnv).status,400);
 assert.equal(previewLeadResponse('mce-contato@example.test','invalid',fixtureEnv).status,400);
 assert.equal(previewLeadResponse('mce-contato@example.test',order,{VERCEL_ENV:'preview'}).status,503);
 assert.equal(previewLeadResponse('mce-contato@example.test',order,{...fixtureEnv,VERCEL_ENV:'production'}),null);
 assert.equal(radarFixtureMode('mce-radar-novo@example.test',fixtureEnv),'new');
 assert.equal(radarFixtureMode('mce-radar-recorrente@example.test',fixtureEnv),'returning');
 assert.equal(radarFixtureMode('nonfixture@example.test',fixtureEnv),'blocked');
 assert.equal(radarFixtureMode('mce-radar-novo@example.test',{VERCEL_ENV:'production'}),'live');
 const leadSource=fs.readFileSync('lib/lead-capture.ts','utf8');
 assert.ok(leadSource.indexOf('if (fixture) return fixture;')<leadSource.indexOf('database = createAdminClient();') && leadSource.includes('if (fixture) return fixture;'));
 const radarSource=fs.readFileSync('app/api/radar/pdf/route.ts','utf8');
 assert.ok(radarSource.indexOf("if(fixture==='blocked')")<radarSource.indexOf("if(fixture==='live')"));
 assert.match(radarSource,/if\(fixture==='live'\)\{\s+const \{data: inserted,error\}=await createAdminClient/);
});
test('five checkout fixtures stay on origin, never contact Kiwify, and are disabled in production',async()=>{
 const offers=fixtureOffers(fixtureEnv);assert.equal(offers.test_mode,true);
 const skus=['estoque','fluxo-de-caixa','dre','precos','fornecedores'];
 assert.equal(new Set(skus.map(sku=>offers[sku])).size,5);
 for(const sku of skus){
  assert.equal(offers[sku],'/api/analytics/test-checkout?tool='+sku);
  const response=fixtureCheckoutResponse(new Request('https://preview.example.test'+offers[sku]),fixtureEnv);
  assert.equal(response.status,200);assert.equal(response.headers.get('X-MCE-Test-Fixture'),'true');
  assert.match(await response.text(),/Não há cobrança, pedido ou solicitação à Kiwify/);
 }
 assert.equal(fixtureCheckoutResponse(new Request('https://preview.example.test/api/analytics/test-checkout?tool=invalid'),fixtureEnv).status,404);
});

const {isolatedAnalyticsEnvironment,blockedIsolatedApi}=require('../lib/analytics-fixtures.ts');
test('preview and explicitly isolated local environment block live API routes and keep real production behavior unchanged',()=>{
 const local={MCE_ANALYTICS_LOCAL_ISOLATION:'true',MCE_ANALYTICS_TEST_ENABLED:'true',MCE_GA4_TEST_MEASUREMENT_ID:'G-TEST12345'};
 for(const env of [fixtureEnv,local]){
  assert.equal(isolatedAnalyticsEnvironment(env),true);
  assert.equal(analyticsFixturePreview(env),true);
  for(const path of ['/api/webhooks/mercadopago','/api/webhooks/kiwify','/api/checkout/mercadopago','/api/admin/users','/api/admin/lead-notifications','/api/auth/callback','/api/chat','/api/loja','/api/trial/request','/api/suppliers','/api/deliverables/generate','/api/analytics/checkout'])assert.equal(blockedIsolatedApi(path,'POST',env),true,path);
  for(const path of ['/api/kiwify','/api/demo-estoque','/api/analytics/config','/api/analytics/test-checkout'])assert.equal(blockedIsolatedApi(path,'GET',env),false,path);
  for(const path of ['/api/contact','/api/leads','/api/radar/pdf'])assert.equal(blockedIsolatedApi(path,'POST',env),false,path);
  assert.equal(blockedIsolatedApi('/api/radar/pdf','GET',env),true);
  assert.equal(previewLeadResponse('real@example.test',order,env).status,400);
  assert.equal(radarFixtureMode('real@example.test',env),'blocked');
 }
 const prod={...fixtureEnv,VERCEL_ENV:'production',MCE_ANALYTICS_LOCAL_ISOLATION:'true'};
 assert.equal(isolatedAnalyticsEnvironment(prod),false);
 assert.equal(blockedIsolatedApi('/api/chat','POST',prod),false);
 assert.equal(radarFixtureMode('mce-radar-novo@example.test',prod),'live');
});
test('Radar preserves all production editions and the five recent full reports',()=>{
 const editions=JSON.parse(fs.readFileSync('app/radar/editions.json','utf8'));
 const dates=editions.map(e=>e.date);
 assert.equal(new Set(dates).size,dates.length);
 for(const date of ['2026-12-21','2026-12-22','2026-12-23','2026-12-24','2026-12-25','2026-12-26','2026-12-27'])assert.ok(dates.includes(date),date);
 for(const edition of editions.filter(e=>e.date>='2026-12-23'))assert.ok(edition.analysis&&edition.charts,edition.date);
});
