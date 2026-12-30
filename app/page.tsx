import { AdvisorPlatform } from '@/components/AdvisorPlatform';
import { radarCatalog } from './radar/catalog';

export default function HomePage() {
  const e=radarCatalog.latest;
  const metrics=[/ptax|dólar/i,/diesel/i,/brent/i,/selic/i].map(pattern=>e.data.find(row=>pattern.test(row[0])&&!/projeção/i.test(row[0])));
  return <AdvisorPlatform radar={
    <aside data-mce-radar-day={e.date} className="mx-auto max-w-7xl px-6 pt-6 lg:px-10">
      <a href="/radar" className="group block border border-brand-line bg-brand-panel px-4 py-4 transition hover:border-brand-gold sm:px-6" aria-label="Ver o resumo executivo e o relatório macroeconômico mais recente">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-sm text-brand-ivory"><strong className="mr-3 text-brand-gold">MCE Insights</strong>Radar Econômico</span>
          <span className="text-xs text-brand-muted">{e.date.split('-').reverse().join('/')} · Atualização diária a partir das 18h</span>
        </div>
        <div className="my-4 grid grid-cols-2 gap-y-4 border-y border-brand-line py-4 md:grid-cols-4">
          {metrics.map((row,i)=>row&&<div key={row[0]} className="pr-2 odd:border-r odd:border-brand-line even:pl-4 md:border-l md:border-brand-line md:pl-6 md:odd:border-r-0 md:first:border-0 md:first:pl-0">
            <p className="text-xs text-brand-muted">{row[0]}</p>
            <p className="my-1 text-lg font-medium tabular-nums text-brand-ivory sm:text-2xl">{row[1]}{i===3?' a.a.':''}</p>
            <p className="text-xs leading-5 text-brand-muted">{i!==3&&<span className="mr-2 text-brand-gold">{row[2].split(' · ')[0]}</span>}{row[3]}</p>
          </div>)}
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
          <span className="text-brand-ivory">{e.title}</span>
          <span className="text-brand-gold group-hover:underline">Ler o resumo executivo e o relatório →</span>
        </div>
      </a>
    </aside>
  }/>;
}