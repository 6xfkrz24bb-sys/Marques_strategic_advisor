import { NextRequest } from 'next/server';
import { cleanString, isEmail, optionalString } from '@/lib/api-validation';
import { getAdvisor } from '@/lib/advisors';
import { badRequest } from '@/lib/http';
import { captureLead } from '@/lib/lead-capture';

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const name = cleanString(body?.name, 160);
  const email = cleanString(body?.email, 180).toLowerCase();
  if (!name || !email) return badRequest('Nome e e-mail são obrigatórios.');
  if (!isEmail(email)) return badRequest('Informe um e-mail válido.');

  const area = getAdvisor(cleanString(body?.agentId, 80));
  const answers: unknown = body?.answers;
  if (!area || !Array.isArray(answers) || answers.length !== area.questions.length
    || !answers.every((answer) => typeof answer === 'boolean')) {
    return badRequest('Responda a todas as perguntas do diagnóstico.');
  }

  const score = Math.round((answers.filter(Boolean).length / area.questions.length) * 100);
  const company = optionalString(body?.company, 160);
  const whatsapp = optionalString(body?.whatsapp, 60);

  return captureLead(request, {
    name, email, whatsapp, company, agent_id: area.id, score, answers, source: 'diagnostico_consultoria'
  }, {
    subject: `Novo diagnóstico pelo site - ${company || name}`,
    title: 'Novo diagnóstico concluído',
    fields: [['Nome', name], ['Empresa', company], ['E-mail', email], ['WhatsApp', whatsapp], ['Área', area.id], ['Resultado', `${score}%`]]
  });
}
