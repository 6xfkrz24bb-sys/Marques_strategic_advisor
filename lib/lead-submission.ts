export const notificationStatuses = ['pending', 'processing', 'sent', 'failed', 'uncertain'] as const;
export type NotificationStatus = typeof notificationStatuses[number];

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(value);
}

export function isNotificationStatus(value: unknown): value is NotificationStatus {
  return notificationStatuses.some((status) => status === value);
}

export class LeadSubmissionError extends Error {
  constructor(message: string, readonly validationError = false) {
    super(message);
  }
}

export async function submitSiteLead(path: '/api/leads' | '/api/contact', key: string, payload: object) {
  const retryMessage = 'Não foi possível confirmar o registro. Tente novamente.';
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(20000)
    });
  } catch {
    throw new LeadSubmissionError('Não foi possível conectar ao site. Tente novamente.');
  }

  const result = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 400 && result?.ok === false && typeof result.error === 'string') {
      throw new LeadSubmissionError(result.error, true);
    }
    throw new LeadSubmissionError(retryMessage);
  }

  if (result?.ok !== true || !isUuid(result.id) || !isNotificationStatus(result.notificationStatus)
    || result.emailSent !== (result.notificationStatus === 'sent')) {
    throw new LeadSubmissionError(retryMessage);
  }

  return { emailSent: result.emailSent as boolean };
}
