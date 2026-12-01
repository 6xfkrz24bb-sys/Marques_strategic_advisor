type Notification = {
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

export async function notifyMateus(notification: Notification) {
  const adminEmail = process.env.ADMIN_NOTIFY_EMAIL;
  const token = process.env.MAILERSEND_API_TOKEN;
  if (!adminEmail || !token) return false;

  const fields = notification.fields.filter(([, value]) => value !== null && value !== undefined && String(value).trim());
  const text = [notification.title, '', ...fields.map(([label, value]) => `${label}: ${String(value)}`)].join('\n');
  const html = `<h2>${escapeHtml(notification.title)}</h2>${fields.map(([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(String(value)).replaceAll('\n', '<br>')}</p>`).join('')}`;

  const response = await fetch('https://api.mailersend.com/v1/email', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: parseSender(process.env.EMAIL_FROM),
      to: [{ email: adminEmail, name: 'Mateus Marques' }],
      subject: notification.subject,
      text,
      html
    })
  });
  return response.ok;
}
