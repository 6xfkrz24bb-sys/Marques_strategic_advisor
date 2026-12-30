/* Real local HTTP routes, no remote providers. Requires isolated env and a local Next server. */
const assert=require('node:assert/strict');
const {test,before}=require('node:test');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const origin=new URL(process.env.MCE_TEST_ORIGIN||'http://127.0.0.1:3187');
assert.ok(['127.0.0.1','localhost','[::1]'].includes(origin.hostname),'Only a loopback test server is allowed');
const request=(path,options)=>fetch(new URL(path,origin),options);
const post=(path,payload,key=randomUUID())=>request(path,{method:'POST',headers:{'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(payload)});
before(async()=>{
 const config=await request('/api/analytics/config');
 assert.equal(config.status,200);const c=await config.json();
 assert.ok(c.debug&&c.gaId&&!c.adsId&&!c.purchaseAttribution,'Requires distinct, explicitly isolated GA4 config');
 const offers=await request('/api/kiwify');
 assert.equal((await offers.json()).test_mode,true,'Requires internal synthetic checkout mode');
 const blocked=await request('/api/admin/users');
 assert.equal(blocked.status,503,'Requires live API isolation');
});
test('every Radar edition renders its actual PDF; only fictitious new or returning readers allowed',async()=>{
 const editions=JSON.parse(fs.readFileSync('app/radar/editions.json','utf8'));
 for(const e of editions){
  const res=await post('/api/radar/pdf',{day:e.date,name:'Pessoa Fictícia',email:'mce-radar-novo@example.test'});
  assert.equal(res.status,200,e.date);assert.equal(res.headers.get('X-MCE-Test-Fixture'),'true');
  assert.equal(res.headers.get('X-MCE-New-Reader'),'true');
  const pdf=Buffer.from(await res.arrayBuffer());
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');assert.ok(pdf.length>10000,e.date);
  assert.ok(res.headers.get('content-disposition').includes(e.date));
 }
 const rec=await post('/api/radar/pdf',{day:editions[0].date,name:'Pessoa Fictícia',email:'mce-radar-recorrente@example.test'});
 assert.equal(rec.status,200);assert.equal(rec.headers.get('X-MCE-New-Reader'),'false');
 assert.equal((await post('/api/radar/pdf',{day:editions[0].date,name:'Pessoa Fictícia',email:'blocked@example.test'})).status,403);
});
test('five fixture checkouts and five real Excel demos are safe',async()=>{
 const {test_mode,...offers}=await (await request('/api/kiwify')).json();
 assert.equal(test_mode,true);assert.equal(Object.keys(offers).length,5);
 for(const [sku,path] of Object.entries(offers)){
  assert.equal(path,'/api/analytics/test-checkout?tool='+sku);
  const res=await request(path);assert.equal(res.status,200);assert.equal(res.headers.get('X-MCE-Test-Fixture'),'true');
  assert.match(await res.text(),/Não há cobrança, pedido ou solicitação à Kiwify/);
 }
 for(const path of ['/api/demo-estoque',...fs.readdirSync('public/demos').filter(n=>n.endsWith('.xlsx')).map(n=>'/demos/'+n)]){
  const response=await request(path);assert.equal(response.status,200,path);
  assert.equal(Buffer.from(await response.arrayBuffer()).subarray(0,4).toString('hex'),'504b0304');
 }
});
test('contact and stock requests respond deterministically without email, production routes denied',async()=>{
 const key=randomUUID();
 for(const email of ['mce-contato@example.test','mce-estoque@example.test']){
  const payload={name:'Pessoa Fictícia',email,subject:'Teste',message:'Fixture sem envio'};
  for(let i=0;i<2;i++){
   const res=await post('/api/contact',payload,key);assert.equal(res.status,200);assert.equal(res.headers.get('X-MCE-Test-Fixture'),'true');
   assert.deepEqual(await res.json(),{ok:true,id:key,notificationStatus:'pending',emailSent:false});
  }
 }
 assert.equal((await post('/api/contact',{name:'Pessoa Fictícia',email:'blocked@example.test',subject:'Teste',message:'Teste'})).status,400);
 for(const path of ['/api/checkout/mercadopago','/api/webhooks/mercadopago','/api/webhooks/kiwify','/api/admin/lead-notifications','/api/trial/request','/api/chat','/api/analytics/checkout'])assert.equal((await post(path,{})).status,503,path);
});
