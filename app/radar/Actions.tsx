'use client';
import {useEffect,useState} from 'react';
import {analyticsPage,trackAnalytics} from '@/lib/analytics-client';
export default function Actions({day}:{day:string}){
 useEffect(()=>{analyticsPage({edition:day})},[day]);
 const [open,toggle]=useState(false),[msg,set]=useState(''),[busy,wait]=useState(false);
 useEffect(()=>{
   function block(ev:Event){if(ev.target instanceof Element && ev.target.closest('main')&&!ev.target.closest('input,textarea,a,button'))ev.preventDefault()}
   const types=['copy','cut','dragstart','contextmenu'];types.forEach(t=>document.addEventListener(t,block));
   return ()=>types.forEach(t=>document.removeEventListener(t,block))
 },[]);
 async function share(){const url=location.origin+'/radar?data='+day;try{if(navigator.share)await navigator.share({title:'MCE Insights',url});else{await navigator.clipboard.writeText(url);set('Link copiado')}}catch{set(url)}}
 async function download(ev:React.FormEvent<HTMLFormElement>){
 ev.preventDefault();if(busy)return;wait(true);set('Preparando sua edição…');
 const data=new FormData(ev.currentTarget);
 try{
 const res=await fetch('/api/radar/pdf',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({day,name:data.get('name'),email:data.get('email')})});
 if(!res.ok||res.headers.get('content-type')!=='application/pdf'){set(res.status===400?'Confira seu nome e e-mail.':'PDF indisponível no momento. Tente novamente.');return}
 const url=URL.createObjectURL(await res.blob());const a=document.createElement('a');a.href=url;a.download='MCE-Radar-'+day+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);trackAnalytics('radar_pdf_download',{edition_date:day});if(res.headers.get('X-MCE-New-Reader')==='true')trackAnalytics('generate_lead',{lead_type:'radar'});set('PDF gerado. Confira os downloads do navegador.');toggle(false)
 }catch{set('Falha de conexão. Tente novamente.')}finally{wait(false)}
 }
 return <div className="tools text-sm" data-mce-radar-day={day}><div className="flex flex-wrap items-center gap-5"><button className="bg-brand-gold px-4 py-3 font-semibold text-[#0c1220]" aria-expanded={open} onClick={()=>{toggle(!open);set('')}}>Baixar relatório completo em PDF</button><button className="text-brand-gold" onClick={share}>Compartilhar edição ↗</button></div>
 {open&&<form onSubmit={download} className="mt-4 max-w-xl space-y-4 border border-white/15 bg-[#131e31] p-5"><h3 className="text-lg">Receba a edição de {day.split('-').reverse().join('/')}</h3>
 <label className="block">Nome<input name="name" autoComplete="name" minLength={2} maxLength={100} required className="mt-1 block w-full bg-white p-3 text-base text-slate-900"/></label>
 <label className="block">E-mail<input type="email" name="email" autoComplete="email" maxLength={254} required className="mt-1 block w-full bg-white p-3 text-base text-slate-900"/></label>
 <p className="text-xs leading-5 text-slate-300">A MCE registra seu nome, e-mail e edição para liberar o PDF neste navegador. O cadastro não inclui mensagens promocionais. Para solicitar a exclusão dos dados, use o contato da <a className="underline" href="/">MCE</a>.</p>
 <button disabled={busy} className="bg-brand-gold px-4 py-3 font-semibold text-[#0c1220]">{busy?'Preparando…':'Cadastrar e baixar PDF'}</button></form>}
 <p role="status" className="mt-2 text-brand-gold">{msg}</p></div>
}