import { prisma } from '@/lib/db/prisma';

export interface AuditInput {
  actorUserId: string;
  action: string;                // e.g. 'application.accept'
  targetType: string;             // e.g. 'application'
  targetId: string;
  diff?: Record<string, unknown>;
}

export async function writeAudit(a: AuditInput): Promise<void> {
  await prisma.auditLog.create({
    data: {
      actorUserId: a.actorUserId,
      action: a.action,
      targetType: a.targetType,
      targetId: a.targetId,
      diff: (a.diff ?? {}) as any,
    },
  });
}
