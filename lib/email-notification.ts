export type Notification = {
  attachment?: { filename: string; content: string; disposition: 'attachment' };
  subject: string;
  title: string;
  fields: Array<[string, string | number | null | undefined]>;
};

function parseSender(value?: string) {
  const fallback = { email: 'no-reply@trial.mailersend.com', name: 'Marques Consultoria Estratégica' };
  if (!value) return fallback;
  const match = value.match(/^(.*)<(.+)>$/);
  if (!match) return { email: value.trim(), name: fallback.name };
  return { name: match[1].trim() || fallback.name, email: match[2].trim() };
}

function escapeHtml(value: string) {
  return value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#039;');
}

type DeliveryResult =
  | { status: 'sent'; messageId: string }
  | { status: 'failed' | 'uncertain'; reason: string; messageId?: string };

export async function notifyMateus(notification: Notification, leadId: string): Promise<DeliveryResult> {
  const adminEmail = process.env.ADMIN_NOTIFY_EMAIL;
  const token = process.env.MAILERSEND_API_TOKEN;
  if (!adminEmail || !token) return { status: 'failed', reason: 'provider_not_configured' };

  const fields = notification.fields.filter(([, value]) => value !== null && value !== undefined && String(value).trim());
  const text = [notification.title, '', ...fields.map(([label, value]) => `${label}: ${String(value)}`)].join('\n');
  const html = `<h2>${escapeHtml(notification.title)}</h2>${fields.map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(String(value)).replaceAll('\n', '<br>')}</p>`).join('')}`;

  const response = await fetch('https://api.mailersend.com/v1/email', {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    redirect: 'manual',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: parseSender(process.env.EMAIL_FROM),
      to: [{ email: adminEmail, name: 'Mateus Marques' }],
      subject: notification.subject,
      tags: [leadId],
      ...(notification.attachment ? { attachments: [notification.attachment] } : {}),
      text,
      html
    })
  });
  const messageId = response.headers.get('x-message-id') || undefined;
  if (response.status === 202 && messageId && response.headers.get('x-send-paused') !== 'true') {
    return { status: 'sent', messageId };
  }
  if ([400, 401, 403, 404, 405, 413, 415, 422, 429].includes(response.status) && !messageId) {
    return { status: 'failed', reason: `provider_http_${response.status}` };
  }
  return {
    status: 'uncertain',
    reason: response.headers.get('x-send-paused') === 'true' ? 'provider_paused' : `provider_http_${response.status}`,
    messageId
  };
}
