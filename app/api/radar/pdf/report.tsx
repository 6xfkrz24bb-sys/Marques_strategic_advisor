import {ImageResponse} from 'next/og';
import sharp from 'sharp';
import type editions from '@/app/radar/editions.json';
type Edition=(typeof editions)[number];

export async function renderReport(e:Edition){
 const blocks:[string,string][]=[['headline',e.title],['label','Resumo executivo'],['body',e.lead],['label','Indicadores e fontes']];
 for(const [n,v,d,r,s] of e.data)blocks.push(['metric',n+'   /   '+v],['source',d+'   •   '+r+'   •   '+s]);
 for(const [label,body] of e.actions)blocks.push(['label',label],['body',body]);
 blocks.push(['label','Fretes e cabotagem'],['body',e.freight],['source','Projeções podem mudar. Simulações ilustrativas. Consulte os links na edição online.']);
 const pages:{line:string,size:number,y:number,color:string}[][]=[[]];
 let y=200;
 for(const [kind,content] of blocks){
 const size=kind==='headline'?46:kind==='label'?33:kind==='source'?23:28;
 const color=kind==='label'?'#855506':kind==='source'?'#485a70':'#0c2038';
 const limit=Math.floor(1050/(size*.61));
 const rows:string[]=[''];
 for(const word of content.split(/\s+/)){let i=rows.length-1;if(rows[i]&&rows[i].length+word.length+1>limit)rows.push(word);else rows[i]+=(rows[i]?' ':'')+word}
 const gap=Math.ceil(size*1.38);
 if(y+gap*rows.length+(kind==='label'||kind==='metric'?85:0)>1560){pages.push([]);y=200}
 for(const line of rows){if(y+gap>1560){pages.push([]);y=200}pages[pages.length-1].push({line,size,y,color});y+=gap}
 y+=kind==='metric'?2:18
 }
 const images:Buffer[]=[];
 for(const [idx,rows] of pages.entries()){
 const png=new ImageResponse(<div style={{display:'flex',width:'100%',height:'100%',backgroundColor:'white',color:'#14233a'}}>
 <div style={{display:'flex',position:'absolute',width:'100%',height:157,backgroundColor:'#0c1220',borderBottom:'7px solid #dfa440',color:'white',padding:'48px 68px',fontSize:36,justifyContent:'space-between'}}><span>MCE Insights   /   Radar Econômico</span><span style={{color:'#ffca66'}}>{e.date.split('-').reverse().join('/')}</span></div>
 {rows.map(({line,size,y,color},i)=><div key={i} style={{position:'absolute',left:68,top:y,color,fontSize:size,whiteSpace:'nowrap'}}>{line}</div>)}
 <div style={{position:'absolute',display:'flex',left:68,top:1590,width:1054,borderTop:'2px solid #d39c36',paddingTop:18,fontSize:21,justifyContent:'space-between'}}><span>© Marques Consultoria Estratégica   •   Uso pessoal   •   marquesadvisors.com.br/radar</span><span>{idx+1} / {pages.length}</span></div>
 </div>,{width:1190,height:1684});
 images.push(await sharp(Buffer.from(await png.arrayBuffer())).jpeg({quality:91}).toBuffer())
 }
 return jpegPdf(images)
}

export function jpegPdf(images:Buffer[]){
 const chunks:Buffer[]=[],offsets=[0];let count=0;
 function add(data:string|Buffer){const b=typeof data==='string'?Buffer.from(data):data;chunks.push(b);count+=b.length}
 function obj(body:string){offsets.push(count);add(offsets.length-1+' 0 obj\n'+body)}
 add('%PDF-1.4\n');obj('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
 obj('<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>\nendobj\n');
 images.forEach((img,i)=>{
 const id=3+3*i;
 obj('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Img '+(id+2)+' 0 R >> >> /Contents '+(id+1)+' 0 R >>\nendobj\n');
 const paint='q 595 0 0 842 0 0 cm /Img Do Q\n';
 obj('<< /Length '+paint.length+' >>\nstream\n'+paint+'endstream\nendobj\n');
 obj('<< /Type /XObject /Subtype /Image /Width 1190 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+img.length+' >>\nstream\n');add(img);add('\nendstream\nendobj\n')
 });
 const start=count;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(const off of offsets.slice(1))add(String(off).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF\n');
 return Buffer.concat(chunks)
}