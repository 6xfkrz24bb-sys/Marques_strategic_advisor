import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { notifyMateus, type Notification } from '@/lib/email-notification';
import { badRequest, serverError } from '@/lib/http';
import { isNotificationStatus, isUuid, type NotificationStatus } from '@/lib/lead-submission';
import { previewLeadResponse } from '@/lib/analytics-fixtures';

type Database = ReturnType<typeof createAdminClient>;

type Lead = {
  name: string;
  email: string;
  whatsapp: string | null;
  company: string | null;
  agent_id: string | null;
  score: number | null;
  answers: boolean[] | { subject: string; message: string }[];
  source: 'diagnostico_consultoria' | 'contact';
};

export function leadResponse(id: string, notificationStatus: NotificationStatus) {
  return NextResponse.json({ ok: true, id, emailSent: notificationStatus === 'sent', notificationStatus });
}

export async function deliverLeadNotification(database: Database, leadId: string, retryFailed: boolean) {
  const { data: claim, error } = await database
    .rpc('claim_lead_notification', { p_lead_id: leadId, p_retry_failed: retryFailed })
    .maybeSingle<{ status: unknown; attempts: number; payload: Notification | null }>();

  if (error) throw error;
  if (!claim) return null;
  if (!isNotificationStatus(claim.status)) throw new Error('Invalid notification state');
  if (!claim.payload) return claim.status;

  // A transport failure can occur after acceptance. Keep it for reconciliation.
  const delivery = await notifyMateus(claim.payload, leadId)
    .catch(() => ({ status: 'uncertain', reason: 'provider_connection' } as const));
  const { data: saved, error: updateError } = await database.rpc('resolve_lead_notification', {
    p_lead_id: leadId,
    p_attempt: claim.attempts,
    p_expected: 'processing',
    p_status: delivery.status,
    p_provider_id: 'messageId' in delivery ? delivery.messageId ?? null : null,
    p_detail: 'reason' in delivery ? delivery.reason : null
  });

  if (updateError) throw updateError;
  return saved === true ? delivery.status : 'uncertain';
}

export async function captureLead(request: NextRequest, lead: Lead, notification: Notification) {
  const key = request.headers.get('Idempotency-Key');
  if (!isUuid(key)) return badRequest('Identificador do envio inválido. Recarregue a página antes de iniciar outro envio.');

  // Preview can exercise the real client confirmation contract, but cannot write or notify.
  const fixture = previewLeadResponse(lead.email, key);
  if (fixture) return fixture;

  let database: Database;
  let leadId: string;
  try {
    database = createAdminClient();
    const { data, error } = await database.rpc('capture_site_lead', {
      p_key: key,
      p_lead: lead,
      p_notification: notification
    });
    if (error?.code === 'PT409') return badRequest('Este envio já está associado a outros dados.', 409);
    if (error || !isUuid(data)) return serverError();
    leadId = data;
  } catch {
    return serverError();
  }

  let status: NotificationStatus | null;
  try {
    status = await deliverLeadNotification(database, leadId, false);
  } catch {
    console.error('Falha ao confirmar o estado da notificação do lead', leadId);
    status = 'uncertain';
  }
  return leadResponse(leadId, status ?? 'uncertain');
}
