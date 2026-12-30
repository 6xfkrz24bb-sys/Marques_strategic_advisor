/* Browser test against a local Next instance. All Google/Kiwify requests are intercepted. */
const assert=require('node:assert/strict');
const { chromium }=require('playwright-core');
const { test,before,after }=require('node:test');
const fs=require('node:fs');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const origin=process.env.MCE_TEST_ORIGIN||'http://127.0.0.1:3187';
let browser;
before(async()=>{browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});});
after(async()=>{await browser?.close();});
async function session(viewport={width:1280,height:900}){
 const context=await browser.newContext({viewport,acceptDownloads:true,serviceWorkers:'block'});
 const network=[],checkout=[],whatsapp=[],captured=[];
 await context.exposeFunction('captureAnalyticsEvent',v=>captured.push(v));
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url());
  // Exercise the actual preview offer API and internal checkout endpoint.
  if(u.origin===origin && u.pathname==='/api/analytics/test-checkout'){checkout.push(u.href);return route.continue();}
  if(u.origin===origin)return route.continue();
  if(u.hostname==='www.googletagmanager.com'){
   network.push(u.href);
   // Test the queued commands and callback without calling Google.
   return route.fulfill({contentType:'application/javascript',body:`
   (function(){
    const original=window.gtag;
    function apply(a){
      if(a[0]==='event'){window.captureAnalyticsEvent({name:a[1]});if(a[2]?.event_callback)setTimeout(a[2].event_callback,0);}
      if(a[0]==='get'&&a[2]==='client_id')a[3]('12345.67890');
    }
    window.dataLayer.forEach(apply);
    window.gtag=function(...a){original(...a);apply(a)}
   })();`});
  }
  if(u.hostname==='wa.me'){whatsapp.push(u.href);return route.fulfill({contentType:'text/html',body:'<h1>WHATSAPP SIMULADO</h1>'});}
  if(u.hostname==='pay.kiwify.com.br'){checkout.push(u.href);return route.abort();}
  return route.abort();
 });
 const page=await context.newPage();
 return {context,page,network,checkout,whatsapp,captured};
}
async function events(page){return page.evaluate(()=>Array.from(window.dataLayer||[]).map(a=>Array.from(a)).filter(a=>a[0]==='event').map(a=>({name:a[1],p:a[2]})));}
const button=(page,label)=>page.getByRole('button',{name:label,exact:true});
async function banner(page){await page.locator('#mce-privacy-banner').waitFor({state:'visible'});}
test('home: no Google before consent or after refusal; site remains usable',async()=>{
 const s=await session();try{
  await s.page.goto(origin+'/?email=private@example.test');await banner(s.page);
  assert.equal(s.network.length,0);assert.deepEqual(await events(s.page),[]);
  await button(s.page,'Rejeitar opcionais').click();
  await s.page.locator('#mce-privacy-banner').waitFor({state:'hidden'});
  await s.page.waitForTimeout(300);assert.equal(s.network.length,0);
  await s.page.goto(origin+'/ferramentas.html?analise=estoque');
  await s.page.locator('#mce-privacy-control').waitFor();
  assert.equal(s.network.length,0);
  assert.equal(await s.page.locator('#title').textContent(),'Raio-X de Estoque');
  assert.equal(await s.page.locator('#mce-privacy-banner').isVisible(),false);
  const dl=s.page.waitForEvent('download');await s.page.locator('#xls').click();const f=await dl;
  assert.match(f.suggestedFilename(),/\.xlsx$/);assert.deepEqual(await events(s.page),[]);
 }finally{await s.context.close();}
});
test('home and Radar: consent, safe URLs, navigation, PDF events, distinct new reader',async()=>{
 const s=await session();try{
  await s.page.goto(origin+'/?email=private@example.test&utm_source=linkedin&utm_campaign=radar&secret=private-value');await banner(s.page);
  await button(s.page,'Aceitar opcionais').click();
  await s.page.waitForFunction(()=>window.dataLayer?.length>3);
  const initial=await events(s.page);
  assert.equal(initial.filter(e=>e.name==='page_view').length,1);
  assert.doesNotMatch(JSON.stringify(initial),/private@example|private-value/);
  assert.match(initial[0].p.page_location,/utm_source=linkedin/);
  // Link to Radar is an actual route; consent stays in localStorage.
  await s.page.goto(origin+'/radar?data=bad&email=private@example.test');
  await s.page.waitForFunction(()=>window.dataLayer?.length>3);
  const radar=await events(s.page);assert.equal(radar.filter(e=>e.name==='page_view').length,1);
  assert.equal(radar.filter(e=>e.name==='radar_view').length,1);
  assert.doesNotMatch(JSON.stringify(radar),/private@example|data=bad/);
  let newReader=true;
  await s.page.route('**/api/radar/pdf',r=>r.fulfill({status:200,contentType:'application/pdf',headers:{'X-MCE-New-Reader':String(newReader)},body:'%PDF-1.4\n% offline fixture\n'}));
  for(let i=0;i<2;i++){
   await s.page.getByRole('button',{name:'Baixar relatório completo em PDF'}).click();
   await s.page.locator('input[name=name]').fill('Pessoa Fictícia');await s.page.locator('input[name=email]').fill('private@example.test');
   const d=s.page.waitForEvent('download');await s.page.getByRole('button',{name:'Cadastrar e baixar PDF'}).click();await d;
   await s.page.getByText('PDF gerado. Confira os downloads do navegador.').waitFor();newReader=false;
  }
  const e=await events(s.page);assert.equal(e.filter(x=>x.name==='radar_pdf_download').length,2);assert.equal(e.filter(x=>x.name==='generate_lead'&&x.p.lead_type==='radar').length,1);
  assert.doesNotMatch(JSON.stringify(e),/private@example|Pessoa Fictícia/);
 }finally{await s.context.close();}
});
test('five tools: one view each, 5 Excel demos, sim completion, checkout click only',async()=>{
 const s=await session();try{
  await s.page.goto(origin+'/ferramentas.html?analise=estoque');await banner(s.page);await button(s.page,'Aceitar opcionais').click();
  await s.page.waitForFunction(()=>window.dataLayer?.length>3);
  const names=['Estoque','Fluxo de caixa','DRE','Formação de preço','Fornecedores'];
  for(let i=0;i<names.length;i++){
   if(i)await s.page.locator('#tabs').getByRole('button',{name:names[i],exact:true}).click();
   const dl=s.page.waitForEvent('download');await s.page.locator('#xls').click();const file=await dl;
   const p=await file.path();assert.equal(fs.readFileSync(p).subarray(0,4).toString('hex'),'504b0304');
  }
  await s.page.locator('#more').click();await s.page.locator('#run').click();
  await s.page.locator('#form').waitFor({state:'hidden'});
  const before=await events(s.page);
  assert.equal(before.filter(e=>e.name==='view_item').length,5);
  assert.equal(before.filter(e=>e.name==='page_view').length,5);
  assert.equal(before.filter(e=>e.name==='demo_download').length,5);
  assert.equal(before.filter(e=>e.name==='tool_analysis_completed').length,1);
  assert.equal(await s.page.evaluate(()=>window.MCEAnalytics.track('purchase',{value:79.9})),false);
  assert.equal(await s.page.evaluate(()=>window.MCEAnalytics.track('refund',{value:79.9})),false);
  // Capture queued events from old page on navigation without sending to Google.

  await s.page.locator('#buy').waitFor();await s.page.waitForFunction(()=>!document.querySelector('#buy').disabled);
  await s.page.locator('#buy').click();await s.page.waitForURL('**/api/analytics/test-checkout?tool=fornecedores');
  await s.page.getByText('Não há cobrança, pedido ou solicitação à Kiwify.',{exact:false}).waitFor();
  await new Promise(r=>setTimeout(r,150));
  assert.equal(s.checkout.length,1);assert.equal(new URL(s.checkout[0]).origin,origin);
  assert.ok(s.captured.some(a=>a.name==='checkout_click'));
  assert.ok(!s.captured.some(a=>a.name==='purchase'));
 }finally{await s.context.close();}
});
test('mobile: banner fits, revoke consent, no reload of Google; private routes not tracked',async()=>{
 const s=await session({width:390,height:844});try{
  await s.page.goto(origin+'/');await banner(s.page);
  const b=await s.page.locator('#mce-privacy-banner').boundingBox();assert.ok(b.x>=0&&b.x+b.width<=390&&b.y+b.height<=844);
  await button(s.page,'Aceitar opcionais').click();await s.page.waitForFunction(()=>window.dataLayer?.length>3);
  await s.page.waitForTimeout(150);
  const count=s.network.length;assert.equal(count,1);
  await button(s.page,'Preferências de cookies').click();await button(s.page,'Rejeitar opcionais').click();
  await s.page.waitForLoadState('load');await s.page.locator('#mce-privacy-control').waitFor();
  await s.page.waitForTimeout(300);assert.equal(s.network.length,count);assert.deepEqual(await events(s.page),[]);
  await s.page.goto(origin+'/admin/analytics');await s.page.getByRole('heading',{name:'MCE Analytics'}).waitFor();
  assert.equal(s.network.length,count);assert.equal(await s.page.locator('#mce-privacy-banner').count(),0);
  assert.ok(await s.page.locator('main').getByText('—',{exact:true}).count()>=12);
  await s.page.goto(origin+'/?payment=success&payment_id=123');await s.page.waitForTimeout(350);
  assert.equal(s.network.length,count);assert.deepEqual(await events(s.page),[]);
 }finally{await s.context.close();}
});

test('WhatsApp: native links and QR image remain usable; only consented clicks counted',async()=>{
 const s=await session();try{
  await s.page.goto(origin+'/?utm_source=mce&utm_medium=email&utm_campaign=prospeccao_jan_2027');await banner(s.page);
  const footer=s.page.locator('footer');const link=footer.getByRole('link',{name:'Conversar no WhatsApp'});
  const qr=footer.getByRole('link',{name:'Abrir conversa com a MCE pelo WhatsApp'});
  await button(s.page,'Rejeitar opcionais').click();
  let popup=s.context.waitForEvent('page');await link.click();let opened=await popup;await opened.getByText('WHATSAPP SIMULADO').waitFor();await opened.close();
  assert.deepEqual(await events(s.page),[]);assert.equal(s.network.length,0);
  await button(s.page,'Preferências de cookies').click();await button(s.page,'Aceitar opcionais').click();
  await s.page.waitForFunction(()=>window.dataLayer?.length>3);
  for(const target of [link,qr]){popup=s.context.waitForEvent('page');await target.click();opened=await popup;await opened.getByText('WHATSAPP SIMULADO').waitFor();await opened.close();}
  const e=(await events(s.page)).filter(x=>x.name==='whatsapp_click');
  assert.deepEqual(e.map(x=>x.p.placement),['footer_link','footer_qr']);
  assert.doesNotMatch(JSON.stringify(e),/wa\.me|5585991366433/);
  assert.match(e[0].p.page_location,/utm_campaign=prospeccao_jan_2027/);
  assert.ok(!(await events(s.page)).some(x=>x.name==='generate_lead'));
 }finally{await s.context.close();}
});

test('contact: only a confirmed registration counts; synthetic response and no CRM or email',async()=>{
 const s=await session();try{
  await s.page.goto(origin+'/?contato=geral');await banner(s.page);
  await button(s.page,'Aceitar opcionais').click();
  let calls=0;
  await s.page.route('**/api/contact',r=>{
   calls++;
   return r.fulfill(calls===1?{status:400,json:{ok:false,error:'Erro de teste'}}:{status:200,json:{ok:true,id:'5f514242-fa0a-4a19-9d0b-9325aa68ee01',notificationStatus:'failed',emailSent:false}});
  });
  await s.page.getByPlaceholder('Seu nome *').fill('Pessoa Fictícia');
  await s.page.getByPlaceholder('Seu e-mail *').fill('private@example.test');
  await s.page.getByPlaceholder('Assunto *').fill('Assunto fictício');
  await s.page.getByPlaceholder('Conte um pouco sobre o desafio da empresa *').fill('Mensagem fictícia');
  await button(s.page,'Enviar para a MCE').click();await s.page.getByText('Erro de teste').waitFor();
  assert.ok(!(await events(s.page)).some(x=>x.name==='generate_lead'));
  await button(s.page,'Enviar para a MCE').click();
  await s.page.getByText('Mensagem registrada. A notificação por e-mail ainda não foi confirmada.').waitFor();
  const es=(await events(s.page)).filter(x=>x.name==='generate_lead');
  assert.equal(calls,2);assert.equal(es.length,1);assert.equal(es[0].p.lead_type,'contato');
  assert.doesNotMatch(JSON.stringify(es),/private@example|Pessoa Fictícia|Mensagem fictícia/);
 }finally{await s.context.close();}
});
