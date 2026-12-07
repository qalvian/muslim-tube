import { getAdminDb } from './firebase.js';

export interface AuditInput {
  actorId: string;
  actorEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  meta?: Record<string, unknown>;
}

export async function writeAuditLog(entry: AuditInput): Promise<void> {
  await getAdminDb()
    .collection('auditLog')
    .add({
      actorId: entry.actorId,
      actorEmail: entry.actorEmail,
      action: entry.action,
      targetType: entry.targetType,
      targetId: entry.targetId,
      meta: entry.meta ?? {},
      createdAt: Date.now(),
    });
}
