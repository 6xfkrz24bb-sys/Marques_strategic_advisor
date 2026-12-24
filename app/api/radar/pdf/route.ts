import {createAdminClient} from '@/lib/supabase/admin';
import editions from '@/app/radar/editions.json';
import {renderReport} from './report';
import {radarFixtureMode} from '@/lib/analytics-fixtures';
export const runtime='nodejs';
export async function POST(req:Request){
 const fail=(status:number)=>new Response(null,{status});
 if(!req.headers.get('content-type')?.startsWith('application/json')||Number(req.headers.get('content-length'))>2048)return fail(400);
 if(req.headers.get('sec-fetch-site')==='cross-site')return fail(403);
 const input=await req.json().catch(()=>null);
 if(typeof input?.email!=='string'||typeof input?.name!=='string')return fail(400);
 const email=input.email.trim().toLowerCase(),name=input.name.trim();
 const edition=editions.find(e=>e.date===input.day);
 if(!edition||name.length<2||name.length>100||!/[a-zÀ-ÿ]/i.test(name)||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split('@').length!==2)return fail(400);
 const fixture=radarFixtureMode(email);
 if(fixture==='blocked')return fail(403);
 try{
 const pdf=await renderReport(edition);
 let newReader=fixture==='new';
 if(fixture==='live'){
  const {data: inserted,error}=await createAdminClient().from('mce_radar_readers').upsert({full_name:name,email,edition:edition.date},{onConflict:'email',ignoreDuplicates:true}).select('email');
  if(error)return fail(503);
  newReader=inserted?.length===1;
 }
 const headers=new Headers({'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="MCE-Radar-'+edition.date+'.pdf"','Cache-Control':'private, no-store','X-Robots-Tag':'noindex','X-MCE-New-Reader':newReader?'true':'false'});
 if(fixture!=='live')headers.set('X-MCE-Test-Fixture','true');
 return new Response(new Uint8Array(pdf),{headers})
 }catch{return fail(503)}
}