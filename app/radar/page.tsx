import editions from './editions.json';
import Actions from './Actions';
import { TrendingUp } from 'lucide-react';
export const metadata={title:'Radar Econômico | MCE Insights',description:'Câmbio, juros, inflação e logística para empresas. Edição diária da Marques Consultoria Estratégica.'};
export default async function Radar({searchParams}:{searchParams:Promise<{data?:string}>}){
 const day=(await searchParams).data;
 const e=editions.find(x=>x.date===day)||editions[0];
 const date=(d:string)=>d.split('-').reverse().join('/');
 return <main className="min-h-screen bg-[#0c1220] text-[#f6f2e8]">
 <style>{'main{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}main input{-webkit-user-select:text;user-select:text}@media print{main{display:none!important}body:after{content:"MCE Insights — cadastre-se em www.marquesadvisors.com.br/radar para baixar a edição."}}'}</style>
 <div className="mx-auto max-w-6xl px-5 pb-14 md:px-10">
 <nav className="flex items-center justify-between gap-5 border-b border-white/15 py-6 text-sm"><a href="/" className="flex items-center gap-2 mce-signature"><TrendingUp color="#f59e0b"/>Marques Consultoria Estratégica</a><a href="/ferramentas.html" className="text-brand-gold">Ferramentas ↗</a></nav>
 <header className="py-9"><div className="flex flex-wrap justify-between gap-3 text-xs tracking-widest text-brand-gold"><strong>MCE INSIGHTS / RADAR ECONÔMICO</strong><span>Atualização diária a partir das 18h · Fortaleza</span></div>
 <p className="mt-8 text-sm text-slate-300">Marques Consultoria Estratégica · Edição de {date(e.date)}</p><h1 className="my-4 max-w-4xl text-4xl font-light leading-tight md:text-5xl">{e.title}</h1><h2 className="mb-2 mt-7 text-sm font-semibold uppercase tracking-widest text-brand-gold">Resumo executivo</h2><p className="max-w-3xl leading-7 text-slate-300">{e.lead}</p><div className="mt-5"><Actions day={e.date}/></div></header>
 <h2 className="mb-5 text-2xl">Indicadores e fontes</h2>
 <div className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/10 bg-white/10 lg:grid-cols-4">{e.data.map(([name,value,detail,ref,source,url])=><article key={name} className="flex flex-col gap-2 bg-[#131e31] p-3 md:p-5"><h2 className="text-sm text-slate-300">{name}</h2><b className="text-lg font-medium tracking-tight md:text-2xl">{value}</b><p className="mb-2 text-xs text-slate-300">{detail}</p><small className="mt-auto text-xs text-slate-400">{ref} · <a href={url} target="_blank" rel="noopener noreferrer" className="text-brand-gold underline">{source} ↗</a></small></article>)}</div>
 <p className="my-6 text-sm text-slate-400">Cada indicador segue seu calendário de divulgação. As simulações são ilustrativas. Projeções podem mudar.</p>
 <p className="text-xs text-slate-400">© Marques Consultoria Estratégica · Uso pessoal. Reprodução e distribuição sem autorização são vedadas.</p><footer className="mt-9 border-t border-white/15 pt-6"><p className="mb-4">Aplique os indicadores ao seu negócio</p><div className="flex flex-wrap gap-5 text-brand-gold"><a href="/ferramentas.html?analise=precos">Simular preços →</a><a href="/ferramentas.html?analise=fluxo-de-caixa">Analisar caixa →</a><a href="/">Conhecer a MCE →</a></div><details className="mt-8"><summary className="cursor-pointer">Histórico de edições</summary>{editions.map(d=><a className="mt-3 block" key={d.date} href={'/radar?data='+d.date}>{date(d.date)} · {d.title}</a>)}</details></footer></div></main>
}