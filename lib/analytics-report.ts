import { createSign } from 'node:crypto';

const eventNames = ['page_view','view_item','radar_view','tool_analysis_completed','demo_download','radar_pdf_download','generate_lead','whatsapp_click','checkout_click','purchase','refund'];
const b64 = (value:object) => Buffer.from(JSON.stringify(value)).toString('base64url');
let cache:{accessToken:string,until:number,key:string}|undefined;
async function googleToken(email:string,key:string) {
  if (cache && cache.key===email && cache.until>Date.now()) return cache.accessToken;
  const now=Math.floor(Date.now()/1000);
  const unsigned=b64({alg:'RS256',typ:'JWT'})+'.'+b64({
    iss:email,scope:'https://www.googleapis.com/auth/analytics.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600
  });
  const signature=createSign('RSA-SHA256').update(unsigned).sign(key.replace(/\\n/g,'\n')).toString('base64url');
  const r=await fetch('https://oauth2.googleapis.com/token',{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+signature}),
    cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)
  });
  if (!r.ok) throw Error('ga auth');
  const d=await r.json();
  if (typeof d.access_token!=='string' || !Number.isFinite(d.expires_in)) throw Error('ga auth');
  cache={accessToken:d.access_token,until:Date.now()+Math.max(0,d.expires_in-60)*1000,key:email};
  return cache.accessToken;
}
type ReportRow = { dimensions:string[], metrics:number[] };
export async function analyticsReport(startDate:string,endDate:string,env:NodeJS.ProcessEnv=process.env) {
  const pid=env.GA4_PROPERTY_ID,email=env.GA4_SERVICE_ACCOUNT_EMAIL,key=env.GA4_SERVICE_ACCOUNT_PRIVATE_KEY;
  if (!pid || !/^\d{5,20}$/.test(pid) || !email || !key) return null;
  const token=await googleToken(email,key);
  const api='https://analyticsdata.googleapis.com/v1beta/properties/'+pid+':runReport';
  async function report(dimensions:string[],metrics:string[],filter?:object):Promise<ReportRow[]> {
    const r=await fetch(api,{
      method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:JSON.stringify({dateRanges:[{startDate,endDate}],dimensions:dimensions.map(name=>({name})),metrics:metrics.map(name=>({name})),limit:1000,...(filter?{dimensionFilter:filter}:{})}),
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)
    });
    if (!r.ok) throw Error('ga report');
    const data=await r.json();
    if (data.rowCount>1000) throw Error('ga report truncated');
    return (Array.isArray(data.rows)?data.rows:[]).map((row:any)=>({
      dimensions:dimensions.map((_,i)=>String(row.dimensionValues?.[i]?.value || '')),
      metrics:metrics.map((_,i)=>Number(row.metricValues?.[i]?.value || 0))
    }));
  }
  const filter={filter:{fieldName:'eventName',inListFilter:{values:eventNames}}};
  const all=await Promise.allSettled([
    report([],['activeUsers','totalUsers','sessions','screenPageViews']),
    report(['eventName'],['eventCount','totalUsers'],filter),
    report(['eventName','customEvent:tool_id'],['eventCount'],filter),
    report(['sessionDefaultChannelGroup'],['sessions']),
    report(['date'],['sessions']),
    report(['eventName','customEvent:edition_date'],['eventCount'],{filter:{fieldName:'eventName',inListFilter:{values:['radar_view','radar_pdf_download']}}})
  ]);
  const get=(i:number)=>all[i].status==='fulfilled'?all[i].value:null;
  return { summary:get(0)?.[0]?.metrics ?? (get(0) ? [0,0,0,0] : null), events:get(1), tools:get(2), channels:get(3), series:get(4), radar:get(5) };
}
export function reportDates(days:number, now=new Date()) {
  const end=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Fortaleza',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const start=new Date(Date.parse(end+'T00:00:00Z')-(days-1)*86400000).toISOString().slice(0,10);
  const until=new Date(Date.parse(end+'T00:00:00-03:00')+86400000).toISOString();
  return {start,end,from:new Date(start+'T00:00:00-03:00').toISOString(),until};
}
