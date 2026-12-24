import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { chartScale, chartValue, type RadarChart, type RadarReport } from '@/app/radar/report-content';

type Line = { text: string; size: number; y: number; color: string };
type PageChart = { chart: RadarChart; y: number };
type Page = { lines: Line[]; charts: PageChart[] };

const pageTop = 200;
const pageBottom = 1560;

function wrap(text: string, limit: number) {
  const rows: string[] = [];
  let row = '';
  for (const word of text.split(/\s+/)) {
    if (row && row.length + word.length + 1 > limit) {
      rows.push(row);
      row = '';
    }
    row += (row ? ' ' : '') + word;
  }
  if (row) rows.push(row);
  return rows;
}

export async function renderReport(edition: RadarReport) {
  const pages: Page[] = [];
  let page: Page;
  let y: number;

  function startPage() {
    page = { lines: [], charts: [] };
    pages.push(page);
    y = pageTop;
  }

  function ensureRoom(height: number) {
    if (y + height > pageBottom) startPage();
  }

  function addText(text: string, size = 28, color = '#0c2038', keepWithNext = 0) {
    const rows = wrap(text, Math.floor(1040 / (size * 0.61)));
    const gap = Math.ceil(size * 1.38);
    ensureRoom(rows.length * gap + keepWithNext);
    for (const row of rows) {
      ensureRoom(gap);
      page.lines.push({ text: row, size, y, color });
      y += gap;
    }
    y += 14;
  }

  function heading(text: string) {
    addText(text, 33, '#855506', 64);
  }

  function addChart(chart: RadarChart) {
    const titleLines = wrap(chart.title, 55).length;
    const sourceLines = wrap(chart.source, 76).length;
    const height = 44 + 38 * titleLines + 56 * chart.rows.length + 29 * sourceLines;
    ensureRoom(height);
    page.charts.push({ chart, y });
    y += height;
  }

  startPage();
  addText(edition.title, 46, '#0c2038', 64);
  heading('Resumo executivo');
  addText(edition.lead);

  if (edition.charts?.length) {
    startPage();
    heading('Gráficos da edição');
    for (const chart of edition.charts) addChart(chart);
  }

  heading('Indicadores e fontes');
  for (const [name, value, detail, reference, source] of edition.data) {
    addText(name + '   /   ' + value, 28, '#0c2038', 102);
    addText([detail, reference, source].join('   •   '), 23, '#485a70');
  }
  if (edition.analysis?.length) {
    heading('Análise completa');
    for (const { title, paragraphs } of edition.analysis) {
      heading(title);
      for (const paragraph of paragraphs) addText(paragraph);
    }
  }
  heading('Três decisões para a empresa');
  for (const [label, body] of edition.actions) {
    heading(label);
    addText(body);
  }
  heading('Fretes e cabotagem');
  addText(edition.freight);
  addText('Cada indicador segue seu calendário de divulgação. Projeções podem mudar. Os links das fontes estão na edição online.', 23, '#485a70');

  const images: Buffer[] = [];
  for (const [index, { lines, charts }] of pages.entries()) {
    const png = new ImageResponse(
      <div style={{ display: 'flex', width: '100%', height: '100%', backgroundColor: 'white', color: '#14233a' }}>
        <div style={{ display: 'flex', position: 'absolute', width: '100%', height: 157, backgroundColor: '#0c1220', borderBottom: '7px solid #dfa440', color: 'white', padding: '48px 68px', fontSize: 36, justifyContent: 'space-between' }}>
          <span>MCE Insights   /   Radar Econômico</span><span style={{ color: '#ffca66' }}>{edition.date.split('-').reverse().join('/')}</span>
        </div>
        {lines.map(({ text, size, y, color }, i) => <div key={i} style={{ position: 'absolute', left: 68, top: y, color, fontSize: size, whiteSpace: 'nowrap' }}>{text}</div>)}
        {charts.map(({ chart, y }) => <PdfChart key={chart.title} chart={chart} top={y} />)}
        <div style={{ position: 'absolute', display: 'flex', left: 68, top: 1590, width: 1054, borderTop: '2px solid #d39c36', paddingTop: 18, fontSize: 21, justifyContent: 'space-between' }}>
          <span>© Marques Consultoria Estratégica   •   marquesadvisors.com.br/radar</span><span>{index + 1} / {pages.length}</span>
        </div>
      </div>,
      { width: 1190, height: 1684 }
    );
    images.push(await sharp(Buffer.from(await png.arrayBuffer())).jpeg({ quality: 91 }).toBuffer());
  }
  return jpegPdf(images);
}

function PdfChart({ chart, top }: { chart: RadarChart; top: number }) {
  const scale = chartScale(chart);
  const barWidth = 1000;
  return <div style={{ position: 'absolute', display: 'flex', flexDirection: 'column', gap: 6, left: 68, top, width: 1054, padding: '10px 22px', backgroundColor: '#f3f5f9', borderLeft: '4px solid #b68d4d' }}>
    {wrap(chart.title, 55).map(line => <div key={line} style={{ display: 'flex', fontSize: 29, fontWeight: 700, color: '#0c2038' }}>{line}</div>)}
    {chart.rows.map(({ label, value }) => <div key={label} style={{ display: 'flex', flexDirection: 'column', height: 50, gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', width: barWidth, fontSize: 23 }}><span>{label}</span><span>{chartValue(value, chart.unit)}</span></div>
      <div style={{ display: 'flex', position: 'relative', width: barWidth, height: 10, backgroundColor: '#dce3ed' }}>
        <div style={{ position: 'absolute', left: Math.round(scale.zero * barWidth), width: 2, height: 10, backgroundColor: '#485a70' }} />
        <div style={{ position: 'absolute', left: Math.round(scale.position(value) * barWidth), width: Math.round(scale.width(value) * barWidth), height: 10, backgroundColor: value < 0 ? '#44688b' : '#a37737' }} />
      </div>
    </div>)}
    {wrap(chart.source, 76).map(line => <div key={line} style={{ display: 'flex', fontSize: 21, color: '#485a70' }}>{line}</div>)}
  </div>;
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