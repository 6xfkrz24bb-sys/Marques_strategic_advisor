import { timingSafeEqual } from 'node:crypto';
import { NextRequest } from 'next/server';
import { badRequest, serverError } from '@/lib/http';
import { deliverLeadNotification, leadResponse } from '@/lib/lead-capture';
import { isUuid } from '@/lib/lead-submission';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST(request: NextRequest) {
  const secret = process.env.LEAD_NOTIFICATION_RETRY_TOKEN;
  if (!secret) return badRequest('Reprocessamento indisponível.', 503);

  const expected = Buffer.from(`Bearer ${secret}`);
  const received = Buffer.from(request.headers.get('authorization') ?? '');
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    return badRequest('Acesso não autorizado.', 401);
  }

  const body = await request.json().catch(() => null);
  if (!isUuid(body?.leadId)) return badRequest('Informe um identificador de lead válido.');

  try {
    const status = await deliverLeadNotification(createAdminClient(), body.leadId, true);
    return status ? leadResponse(body.leadId, status) : badRequest('Notificação não encontrada.', 404);
  } catch {
    return serverError();
  }
}
