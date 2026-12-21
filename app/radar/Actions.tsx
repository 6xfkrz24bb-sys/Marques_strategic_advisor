'use client';
import {useState} from 'react';
export default function Actions({day}:{day:string}){
 const [msg,set]=useState('');
 async function share(){const url=location.origin+'/radar?data='+day;try{if(navigator.share)await navigator.share({title:'MCE Insights',url});else{await navigator.clipboard.writeText(url);set('Link copiado')}}catch{set(url)}}
 return <div className="tools flex flex-wrap gap-5 text-sm text-brand-gold"><button onClick={()=>window.print()}>Imprimir / Salvar PDF</button><button onClick={share}>Compartilhar edição ↗</button><span role="status">{msg}</span></div>
}