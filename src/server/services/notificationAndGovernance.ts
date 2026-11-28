import crypto from 'node:crypto';
import type {
  NotificationRecord,
  ProductDecisionRecord,
} from '../../domain/entities.ts';
import type { IDataRepository } from '../repositories/dataRepository.ts';

export async function dispatchLifecycleNotification(
  repo: IDataRepository,
  params: {
    recipientId: string;
    businessId?: string;
    eventType: string;
    relatedEntityType?: NotificationRecord['relatedEntityType'];
    relatedEntityId?: string;
    titleAr: string;
    bodyAr: string;
    emailSubjectAr?: string;
  }
): Promise<NotificationRecord> {
  const now = new Date().toISOString();
  const notification: NotificationRecord = {
    id: `ntf_${crypto.randomUUID().slice(0, 12)}`,
    recipientId: params.recipientId,
    businessId: params.businessId,
    channel: 'IN_APP',
    eventType: params.eventType,
    relatedEntityType: params.relatedEntityType,
    relatedEntityId: params.relatedEntityId,
    titleAr: params.titleAr,
    bodyAr: params.bodyAr,
    emailReadyPayload: {
      toUserIdOrRole: params.recipientId,
      subjectAr: params.emailSubjectAr ?? params.titleAr,
      bodyAr: params.bodyAr,
      queuedAt: now,
    },
    isRead: false,
    createdAt: now,
  };
  await repo.createNotification(notification);
  return notification;
}

export async function checkProductDecisionApproved(
  repo: IDataRepository,
  decisionId: string
): Promise<{ approved: boolean; decision: ProductDecisionRecord | null }> {
  const decision = await repo.getProductDecisionById(decisionId);
  if (!decision) {
    return { approved: false, decision: null };
  }
  const status = decision.status ?? 'APPROVED';
  return { approved: status === 'APPROVED', decision };
}

export function buildCairoIsoRange(
  dateCairo: string,
  startTimeCairo = '18:00',
  endTimeCairo?: string,
  durationMinutes = 240
): { eventDateCairo: string; startAtCairo: string; endAtCairo: string } {
  const startAtCairo = `${dateCairo}T${startTimeCairo}:00+02:00`;
  if (endTimeCairo) {
    return {
      eventDateCairo: startAtCairo,
      startAtCairo,
      endAtCairo: `${dateCairo}T${endTimeCairo}:00+02:00`,
    };
  }
  const [h, m] = startTimeCairo.split(':').map(Number);
  const totalMin = h * 60 + m + durationMinutes;
  const clampedMin = Math.min(totalMin, 23 * 60 + 59);
  const endH = String(Math.floor(clampedMin / 60)).padStart(2, '0');
  const endM = String(clampedMin % 60).padStart(2, '0');
  return {
    eventDateCairo: startAtCairo,
    startAtCairo,
    endAtCairo: `${dateCairo}T${endH}:${endM}:00+02:00`,
  };
}
