'use client';
import { useEffect, useState } from 'react';
import { createClient } from '@/lib/supabase/client';

type Row={dimensions:string[],metrics:number[]};
type Finance={sku:string,approved:number,reversed:number,gross_cents:number,reversed_cents:number,attributed:number,uncertain:number};
type Data={dates:{start:string,end:string},ga:{summary:number[]|null,events:Row[]|null,tools:Row[]|null,channels:Row[]|null,series:Row[]|null,radar:Row[]|null}|null,finance:Finance[]|null,readerRegistrations:number|null};
const tools=[['estoque','Raio-X de Estoque'],['fluxo-de-caixa','Fluxo de Caixa'],['dre','DRE Gerencial'],['precos','Formação de Preço'],['fornecedores','Gestão de Fornecedores']];
const num=(v:number|null|undefined)=>v==null?'—':new Intl.NumberFormat('pt-BR').format(v);
const money=(v:number|null|undefined)=>v==null?'—':new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(v/100);
const card='rounded-lg border border-white/10 bg-[#131e31] p-4';
export default function AnalyticsPage(){
  const [days,setDays]=useState(30),[data,setData]=useState<Data|null>(null),[status,setStatus]=useState('Verificando acesso…');
  useEffect(()=>{
    let cancelled=false;setData(null);setStatus('Verificando acesso…');
    async function load(){
      try{
        const {data:{session}}=await createClient().auth.getSession();
        if(!session?.access_token){if(!cancelled)setStatus('Faça login como administrador para consultar dados reais.');return;}
        const res=await fetch('/api/admin/analytics?days='+days,{headers:{Authorization:'Bearer '+session.access_token},cache:'no-store'});
        const json=await res.json();
        if(cancelled)return;
        if(!res.ok||!json.ok){setStatus(json.error||'Dados indisponíveis.');return;}
        setData(json);setStatus('Dados agregados · período de '+json.dates.start+' a '+json.dates.end);
      }catch{if(!cancelled)setStatus('Não foi possível consultar os dados.');}
    } void load();return()=>{cancelled=true};
  },[days]);
  const events=data?.ga?.events,find=(event:string)=>events==null?null:events.find(r=>r.dimensions[0]===event)?.metrics[0]??0;
  const fin=data?.finance;
  const total=(k:keyof Omit<Finance,'sku'>)=>fin==null?null:fin.reduce((s,r)=>s+Number(r[k]),0);
  const gross=total('gross_cents'),reversed=total('reversed_cents');
  const summary=data?.ga?.summary;
  const leadUsers=events==null?null:events.find(r=>r.dimensions[0]==='generate_lead')?.metrics[1]??0;
  const leadConversion=leadUsers!=null && summary?.[1] ? (100 * leadUsers / summary[1]).toLocaleString('pt-BR',{maximumFractionDigits:2})+'%' : '—';
  const kpis=[['Usuários ativos',num(summary?.[0])],['Sessões',num(summary?.[2])],['Visualizações',num(summary?.[3])],['Cadastros Radar · únicos',num(data?.readerRegistrations)],['Leads no GA4',num(find('generate_lead'))],['Downloads Excel',num(find('demo_download'))],['PDF Radar',num(find('radar_pdf_download'))],['Cliques WhatsApp',num(find('whatsapp_click'))],['Cliques Kiwify',num(find('checkout_click'))],['Vendas aprovadas · Kiwify',num(total('approved'))],['Estornos/chargebacks',num(total('reversed'))],['Receita bruta cobrada',money(gross)],['Receita após estornos¹',money(gross==null||reversed==null?null:gross-reversed)]];
  const byTool=(sku:string,event:string)=>data?.ga?.tools==null?null:data.ga.tools.find(r=>r.dimensions[0]===event&&r.dimensions[1]===sku)?.metrics[0]??0;
  const peak=Math.max(1,...(data?.ga?.series||[]).map(r=>r.metrics[0]));
  return <main className="mx-auto max-w-7xl px-5 py-9 text-brand-ivory">
    <a href="/admin" className="text-brand-gold underline">← Administração</a>
    <header className="mt-5 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-5">
      <div><p className="text-xs uppercase tracking-widest text-brand-gold">Marques Consultoria Estratégica</p><h1 className="mt-2 text-3xl font-light">MCE Analytics</h1><p className="mt-2 text-sm text-slate-300" role="status">{status}</p></div>
      <label className="text-sm text-slate-300">Período <select className="ml-2 rounded border border-white/20 bg-[#131e31] p-2" value={days} onChange={e=>setDays(+e.target.value)}><option value={7}>7 dias</option><option value={30}>30 dias</option><option value={90}>90 dias</option></select></label>
    </header>
    <div className="mt-4 flex flex-wrap gap-3 text-sm">
      <span className={card}>GA4: {summary?'conectado':'sem dados conectados'}</span>
      <span className={card}>Kiwify: {fin!=null?'base de pedidos verificados':'sem dados conectados'}</span>
      <span className={card}>GA4 mede apenas navegação autorizada.</span>
    </div>
    <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{kpis.map(([label,value])=><article key={label} className={card}><p className="text-xs text-slate-300">{label}</p><p className="mt-2 text-2xl tabular-nums text-brand-gold">{value}</p></article>)}</div>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <section className={card}><h2 className="text-lg text-brand-gold">Evolução das sessões</h2>{data?.ga?.series?.length?<div className="mt-4 flex h-40 items-end gap-1" role="img" aria-label="Sessões por dia">{data.ga.series.slice().sort((a,b)=>a.dimensions[0].localeCompare(b.dimensions[0])).map(r=><div key={r.dimensions[0]} className="flex-1 rounded-t bg-brand-gold" title={r.dimensions[0]+': '+r.metrics[0]} style={{height:Math.max(1,100*r.metrics[0]/peak)+'%'}}/>)}</div>:<p className="mt-5 text-sm text-slate-400">Aguardando conexão com GA4.</p>}</section>
      <section className={card}><h2 className="text-lg text-brand-gold">Canais de aquisição</h2>{data?.ga?.channels?.length?<div className="mt-3 space-y-2">{data.ga.channels.slice().sort((a,b)=>b.metrics[0]-a.metrics[0]).map(r=><p key={r.dimensions[0]} className="flex justify-between border-b border-white/10 pb-2 text-sm"><span>{r.dimensions[0]}</span><b>{num(r.metrics[0])}</b></p>)}</div>:<p className="mt-5 text-sm text-slate-400">Aguardando conexão com GA4.</p>}</section>
    </div>
    <section className={card+' mt-4'}><h2 className="text-lg text-brand-gold">Desempenho comercial por produto</h2><p className="mt-2 text-sm text-slate-300">Cliques são intenções, não pagamentos. Vendas são pedidos verificados pela Kiwify.</p><div className="mt-3 overflow-x-auto"><table className="w-full text-left text-sm whitespace-nowrap"><thead><tr className="text-slate-300">{['Produto','Visualizações','Simulações','Demos','Cliques','Aprovadas','Estornos','Receita bruta'].map(t=><th key={t} className="p-3">{t}</th>)}</tr></thead><tbody>{tools.map(([sku,label])=>{const r=fin?.find(r=>r.sku===sku);return <tr key={sku} className="border-t border-white/10"><th scope="row" className="p-3 font-medium">{label}</th>{['view_item','tool_analysis_completed','demo_download','checkout_click'].map(e=><td key={e} className="p-3 tabular-nums">{num(byTool(sku,e))}</td>)}<td className="p-3">{num(fin==null?null:r?.approved??0)}</td><td className="p-3">{num(fin==null?null:r?.reversed??0)}</td><td className="p-3">{money(fin==null?null:r?.gross_cents??0)}</td></tr>})}</tbody></table></div></section>
    <div className="mt-4 grid gap-4 lg:grid-cols-2">
      <section className={card}><h2 className="text-lg text-brand-gold">Radar por edição</h2>{data?.ga?.radar?.length?<div className="mt-3 space-y-2">{data.ga.radar.filter(r=>/^20\d{2}-\d{2}-\d{2}$/.test(r.dimensions[1])).map(r=><p key={r.dimensions.join(':')} className="flex justify-between gap-3 border-b border-white/10 pb-2 text-sm"><span>{r.dimensions[1]} · {r.dimensions[0]==='radar_view'?'Leituras':'PDFs'}</span><b>{num(r.metrics[0])}</b></p>)}</div>:<p className="mt-4 text-sm text-slate-400">Aguardando dimensões GA4 e dados de edição.</p>}</section>
      <section className={card}><h2 className="text-lg text-brand-gold">Conversão e qualidade da medição</h2><dl className="mt-3 space-y-3 text-sm"><div className="flex justify-between"><dt>Usuários com lead (GA4)</dt><dd>{num(leadUsers)}</dd></div><div className="flex justify-between"><dt>Taxa de usuários com lead (GA4)</dt><dd>{leadConversion}</dd></div><div className="flex justify-between"><dt>Pedidos enviados ao GA4²</dt><dd>{num(total('attributed'))}</dd></div><div className="flex justify-between"><dt>Envios pendentes de verificação</dt><dd>{num(total('uncertain'))}</dd></div><div className="flex justify-between"><dt>Compras no GA4</dt><dd>{num(find('purchase'))}</dd></div></dl><p className="mt-4 text-xs text-slate-400">Não dividimos vendas totais por cliques GA4: a cobertura e as populações são diferentes.</p></section>
    </div>
    <p className="mt-4 text-xs leading-relaxed text-slate-400">¹ Receita cobrada menos estornos do período, antes das taxas e tributos; não representa repasse líquido. ² Entrega HTTP confirmada, sujeita à conferência nas métricas do GA4. Dados Kiwify somente desde a ativação do webhook, sem carga histórica automática. — significa indisponível, não zero.</p>
  </main>;
}
