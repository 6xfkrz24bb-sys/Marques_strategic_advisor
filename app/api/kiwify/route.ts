import { NextResponse } from 'next/server';
import { fixtureOffers, isolatedAnalyticsEnvironment } from '@/lib/analytics-fixtures';
export const dynamic='force-dynamic';
const offers={
  "estoque": "https://pay.kiwify.com.br/xE0yD7p",
  "fluxo-de-caixa": "https://pay.kiwify.com.br/o95NlS0",
  "dre": "https://pay.kiwify.com.br/8Un9o6r",
  "precos": "https://pay.kiwify.com.br/5VtL9CP",
  "fornecedores": "https://pay.kiwify.com.br/HyFRe6H"
};
export function GET(){
 if(isolatedAnalyticsEnvironment())return NextResponse.json(fixtureOffers(),{headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex'}});
 const verified=process.env.MCE_KIWIFY_VERIFIED==='true';
 return NextResponse.json(verified?offers:{},{headers:{'Cache-Control':'no-store'}});
}
