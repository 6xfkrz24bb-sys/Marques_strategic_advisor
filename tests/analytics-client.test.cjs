/* Executable VM harness for the shipped browser script; no browser/network or real GA account. */
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {runInNewContext}=require('node:vm');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs');
const source=fs.readFileSync('public/mce-analytics.js','utf8');
function element(tag='') {
 const handlers={};
 const children=new Map();
 return {tag,hidden:false,checked:false,disabled:false,handlers,setAttribute(){},focus(){},
  querySelector(s){if(!children.has(s))children.set(s,element(s));return children.get(s);},
  addEventListener(n,fn){handlers[n]=fn;},
  click(choice){handlers.click?.({target:{closest:()=>({dataset:{choice}})}});}
 };
}
async function runtime(path='/',prefs=new Map(),config={gaId:'G-TEST12345',adsId:'',debug:true,purchaseAttribution:false}) {
 const appended=[],body=[],requests=[],nav=[],handlers={};
 const location=new URL('https://preview.example.test'+path);
 location.reload=()=>nav.push('reload');location.assign=u=>nav.push(u);
 const document={readyState:'complete',referrer:'https://linkedin.com/path?email=private@test',cookie:'',
   querySelector(){return null;},createElement:element,head:{append:x=>appended.push(x)},body:{append:(...x)=>body.push(...x)},addEventListener(){}};
 const window={addEventListener:(n,f)=>handlers[n]=f};
 runInNewContext(source,{window,document,location,localStorage:{getItem:k=>prefs.get(k)||null,setItem:(k,v)=>prefs.set(k,v),removeItem:k=>prefs.delete(k)},
  URL,URLSearchParams,crypto:{randomUUID},Date,AbortSignal,setTimeout,clearTimeout,
  fetch:async(url,options)=>{requests.push([url,options]);return {ok:true,json:async()=>config};}});
 await new Promise(r=>setImmediate(r));
 const events=()=>Array.from(window.dataLayer||[],a=>Array.from(a)).filter(a=>a[0]==='event').map(a=>({name:a[1],p:a[2]}));
 const scripts=()=>appended.filter(x=>x.tag==='script');
 return {window,document,location,prefs,requests,nav,handlers,events,scripts,banner:body[1]};
}
test('first-party client: default denial, rejected consent persists without Google',async()=>{
 const r=await runtime('/?email=private@example.test');
 assert.equal(r.scripts().length,0);assert.equal(r.events().length,0);
 assert.equal(r.window.MCEAnalytics.track('demo_download',{tool_id:'estoque'}),false);
 r.banner.click('reject');
 assert.equal(r.scripts().length,0);
 const next=await runtime('/ferramentas.html?analise=estoque',r.prefs);
 assert.equal(next.banner.hidden,true);assert.equal(next.scripts().length,0);assert.equal(next.events().length,0);
});
test('first-party client: affirmative consent, safe page URL, allowlist, virtual page dedupe and five tools',async()=>{
 const r=await runtime('/ferramentas.html?analise=estoque&email=pii@example.test&utm_source=linkedin&utm_campaign=invalido');
 r.banner.click('accept');
 assert.equal(r.scripts().length,1);assert.match(r.scripts()[0].src,/G-TEST12345/);
 assert.equal(r.events().filter(e=>e.name==='page_view').length,1);
 for(const tool of ['estoque','fluxo-de-caixa','dre','precos','fornecedores']){
  r.window.MCEAnalytics.page({tool});
  assert.equal(r.window.MCEAnalytics.track('demo_download',{tool_id:tool,email:'pii@example.test'}),true);
 }
 assert.equal(r.events().filter(e=>e.name==='view_item').length,5);
 assert.equal(r.events().filter(e=>e.name==='page_view').length,5);
 assert.equal(r.events().filter(e=>e.name==='demo_download').length,5);
 assert.equal(r.window.MCEAnalytics.track('tool_analysis_completed',{tool_id:'fornecedores',row_name:'Fornecedor privado',amount:1000}),true);
 assert.equal(r.events().filter(e=>e.name==='tool_analysis_completed').length,1);
 assert.doesNotMatch(JSON.stringify(r.events()),/Fornecedor privado|row_name|amount/);
 assert.equal(r.events()[0].p.page_referrer,'https://linkedin.com/');
 assert.match(r.events()[0].p.page_location,/utm_source=linkedin/);
 assert.doesNotMatch(JSON.stringify(r.events()),/pii@example|private@test|invalido/);
 assert.equal(r.window.MCEAnalytics.track('purchase',{value:79.9}),false);
 assert.equal(r.window.MCEAnalytics.track('refund',{value:79.9}),false);
 assert.equal(r.window.MCEAnalytics.track('generate_lead',{lead_type:'pii@example.test'}),false);
});
test('first-party client: Radar and checkout are separate events, private routes silent',async()=>{
 const r=await runtime('/radar?email=pii@example.test');r.window.MCEAnalytics.page({edition:'2026-12-22'});r.banner.click('accept');
 assert.equal(r.events().filter(e=>e.name==='radar_view').length,1);
 assert.equal(r.window.MCEAnalytics.track('radar_pdf_download',{edition_date:'2026-12-22'}),true);
 assert.equal(r.window.MCEAnalytics.track('generate_lead',{lead_type:'radar',email:'pii@example.test'}),true);
 await r.window.MCEAnalytics.checkout('https://pay.kiwify.com.br/OfflineFixture','dre');
 assert.equal(r.nav[0],'https://pay.kiwify.com.br/OfflineFixture');
 assert.equal(r.events().filter(e=>e.name==='checkout_click').length,1);assert.equal(r.events().filter(e=>e.name==='purchase').length,0);
 assert.doesNotMatch(JSON.stringify(r.events()),/pii@example/);
 const privatePage=await runtime('/admin/analytics',r.prefs);
 assert.equal(privatePage.requests.length,0);assert.equal(privatePage.scripts().length,0);
 const returned=await runtime('/?payment=success&payment_id=123',r.prefs);
 assert.equal(returned.requests.length,0);assert.equal(returned.scripts().length,0);
});
test('first-party client: revoke stops new events and reloads without tags',async()=>{
 const r=await runtime('/');r.banner.click('accept');assert.equal(r.scripts().length,1);
 r.banner.click('reject');assert.deepEqual(r.nav,['reload']);
 assert.equal(r.window['ga-disable-G-TEST12345'],true);
 assert.equal(r.window.MCEAnalytics.track('generate_lead',{lead_type:'contato'}),false);
 const next=await runtime('/',r.prefs);assert.equal(next.scripts().length,0);
});

test('tool simulator wires the analytics event only after successful render and closing the form',()=>{
 const html=fs.readFileSync('public/ferramentas.html','utf8');
 assert.equal((html.match(/\.track\('tool_analysis_completed'/g)||[]).length,1);
 assert.match(html,/render\(\);el\('form'\)\.close\(\)\s+window\.MCEAnalytics\?\.track\('tool_analysis_completed',\{tool_id:slugs\[tab\]\}\)/);
});

test('WhatsApp: no event without consent; allowlisted placement only; no false lead',async()=>{
 const r=await runtime('/?utm_source=mce&utm_medium=email&utm_campaign=prospeccao_jan_2027&email=private@example.test');
 assert.equal(r.window.MCEAnalytics.track('whatsapp_click',{placement:'footer_link'}),false);
 r.banner.click('accept');
 assert.equal(r.window.MCEAnalytics.track('whatsapp_click',{placement:'footer_link',phone:'private-phone',email:'private@example.test'}),true);
 assert.equal(r.window.MCEAnalytics.track('whatsapp_click',{placement:'footer_qr'}),true);
 assert.equal(r.window.MCEAnalytics.track('whatsapp_click',{placement:'arbitrary-private-text'}),false);
 const events=r.events().filter(e=>e.name==='whatsapp_click');
 assert.equal(events.length,2);
 assert.deepEqual(events.map(e=>e.p.placement),['footer_link','footer_qr']);
 assert.doesNotMatch(JSON.stringify(events),/private-phone|private@example|arbitrary-private-text|wa\.me/);
 assert.match(events[0].p.page_location,/utm_campaign=prospeccao_jan_2027/);
 assert.equal(r.events().filter(e=>e.name==='generate_lead').length,0);
 r.banner.click('reject');
 assert.equal(r.window.MCEAnalytics.track('whatsapp_click',{placement:'footer_link'}),false);
});
test('public WhatsApp links and current Radar download label retain analytics hooks',()=>{
 const candidate=fs.readFileSync('components/AdvisorPlatform.tsx','utf8');
 const footer=candidate.slice(candidate.indexOf('<footer'),candidate.indexOf('</footer>')+9);
 assert.equal((footer.match(/trackAnalytics\('whatsapp_click'/g)||[]).length,2);
 assert.match(footer,/href="https:\/\/wa\.me\/5585991366433\?s=p"[^\n]*placement: 'footer_link'/);
 assert.match(footer,/href="https:\/\/wa\.me\/5585991366433\?s=p"[^\n]*placement: 'footer_qr'/);
 assert.match(footer,/src="data:image\/png;base64,/);
 const radar=fs.readFileSync('app/radar/Actions.tsx','utf8');
 assert.match(radar,/Baixar relatório completo em PDF/);
 assert.match(radar,/data-mce-radar-day=\{day\}/);
 assert.match(radar,/trackAnalytics\('radar_pdf_download'/);
 assert.match(radar,/X-MCE-New-Reader/);
});

test('Radar waits for canonical date and counts one view per actual edition, never hydration/repeated callbacks',async()=>{
 const r=await runtime('/radar');
 r.banner.click('accept');
 assert.equal(r.events().filter(e=>e.name==='page_view').length,0);
 const config=Array.from(r.window.dataLayer,a=>Array.from(a)).find(a=>a[0]==='config');
 assert.equal(config[2].send_page_view,false);
 r.window.MCEAnalytics.page({edition:'2026-12-23'});
 r.window.MCEAnalytics.page({edition:'2026-12-23'});
 assert.equal(r.events().filter(e=>e.name==='page_view').length,1);
 assert.equal(r.events().filter(e=>e.name==='radar_view').length,1);
 r.window.MCEAnalytics.page({edition:'2026-12-22'});
 assert.equal(r.events().filter(e=>e.name==='page_view').length,2);
 assert.equal(r.events().filter(e=>e.name==='radar_view').length,2);
});
test('preview checkout is internal, optional, and can never create a purchase or attribution request',async()=>{
 const r=await runtime('/ferramentas.html?analise=dre');
 const fixture='/api/analytics/test-checkout?tool=dre';
 await r.window.MCEAnalytics.checkout(fixture,'dre');
 assert.equal(r.nav[0],fixture);
 assert.equal(r.events().length,0);
 r.banner.click('accept');
 await r.window.MCEAnalytics.checkout(fixture,'dre');
 assert.equal(r.nav[1],fixture);
 assert.equal(r.events().filter(e=>e.name==='checkout_click').length,1);
 assert.equal(r.events().filter(e=>e.name==='purchase').length,0);
 assert.equal(r.requests.filter(x=>x[0]==='/api/analytics/checkout').length,0);
 await r.window.MCEAnalytics.checkout('/api/analytics/test-checkout?tool=estoque','dre');
 assert.equal(r.nav.length,2);
});
