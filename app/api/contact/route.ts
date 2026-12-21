import { readReport } from '@/lib/report-attachment';
import { NextRequest } from 'next/server';
import { cleanString, isEmail, optionalString } from '@/lib/api-validation';
import { badRequest } from '@/lib/http';
import { captureLead } from '@/lib/lead-capture';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const email = cleanString(body?.email, 180).toLowerCase();
  const subject = cleanString(body?.subject, 180);
  const message = cleanString(body?.message, 4000);
  if (!email || !subject || !message) return badRequest('E-mail, assunto e mensagem são obrigatórios.');
  if (!isEmail(email)) return badRequest('Informe um e-mail válido.');

  const report = body?.report === undefined ? null : readReport(body.report);
  if (body?.report !== undefined && !report) {
    return badRequest('Anexo inválido. Use um XLSX simples só com valores ou CSV UTF-8, sem fórmulas, links externos ou macros, até 2 MB.');
  }
  const name = cleanString(body?.name, 160) || 'Contato via site';
  const whatsapp = optionalString(body?.whatsapp, 60);
  const company = optionalString(body?.company, 160);

  return captureLead(request, {
    name, email, whatsapp, company, agent_id: null, score: null, answers: [{ subject, message }], source: 'contact'
  }, {
    ...(report ? { attachment: report } : {}),
    subject: `Novo contato pelo site - ${subject}`,
    title: 'Nova mensagem recebida pela Marques Consultoria Estratégica',
    fields: [['Nome', name], ['Empresa', company], ['E-mail', email], ['WhatsApp', whatsapp], ['Assunto', subject], ['Mensagem', message]]
  });
}
