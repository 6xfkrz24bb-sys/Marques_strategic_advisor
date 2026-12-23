import { NextRequest, NextResponse } from 'next/server';
import { getUserFromBearer } from '@/lib/http';
import { isAdminEmail } from '@/lib/usage';
import { createAdminClient } from '@/lib/supabase/admin';
import { analyticsReport, reportDates } from '@/lib/analytics-report';
export const dynamic='force-dynamic';
export const runtime='nodejs';
const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store','X-Robots-Tag':'noindex'}});
export async function GET(request:NextRequest) {
  // The preview never reads production analytics or commercial data.
  if (process.env.VERCEL_ENV!=='production' || new URL(request.url).hostname!=='www.marquesadvisors.com.br') return reply({ok:false,error:'Painel de dados reais desativado neste ambiente.'},503);
  const user=await getUserFromBearer(request).catch(()=>null);
  if (!user) return reply({ok:false,error:'Faça login para acessar.'},401);
  if (!isAdminEmail(user.email)) return reply({ok:false,error:'Acesso restrito.'},403);
  const days=Number(request.nextUrl.searchParams.get('days')||'30');
  if (![7,30,90].includes(days)) return reply({ok:false,error:'Período inválido.'},400);
  const dates=reportDates(days);
  const sources=await Promise.allSettled([
    analyticsReport(dates.start,dates.end),
    (async()=>{
      if (process.env.MCE_KIWIFY_ANALYTICS_ENABLED!=='true') return null;
      const db=createAdminClient();
      const {data,error}=await db.rpc('mce_analytics_financial_summary',{p_from:dates.from,p_until:dates.until});
      if (error) throw Error('finance');return data;
    })(),
    (async()=>{
      const {count,error}=await createAdminClient().from('mce_radar_readers').select('*',{head:true,count:'exact'}).gte('created_at',dates.from).lt('created_at',dates.until);
      if (error) throw Error('readers');return count;
    })()
  ]);
  const get=(i:number)=>sources[i].status==='fulfilled'?sources[i].value:null;
  return reply({ok:true,dates:{start:dates.start,end:dates.end},ga:get(0),finance:get(1),readerRegistrations:get(2)});
}
