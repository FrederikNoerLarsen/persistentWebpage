import { prisma } from '@/lib/db/prisma';

export interface UpsertUserInput { discordId: string; displayName: string; avatarUrl: string | null; }
export async function upsertUser(i: UpsertUserInput) {
  return prisma.user.upsert({
    where: { discordId: i.discordId },
    update: { displayName: i.displayName, avatarUrl: i.avatarUrl, lastSeenAt: new Date() },
    create: { discordId: i.discordId, displayName: i.displayName, avatarUrl: i.avatarUrl },
  });
}

export interface SubmitAppInput {
  applicantUserId: string;
  charName: string;
  className: string;
  spec: string;
  role: string;
  answers: Record<string, unknown>;
}
export async function submitApplication(i: SubmitAppInput) {
  return prisma.application.create({
    data: {
      applicantUserId: i.applicantUserId,
      charName: i.charName,
      class: i.className,
      spec: i.spec,
      role: i.role,
      answers: i.answers as any,
      status: 'pending',
    },
  });
}

export async function listApplications(status?: string) {
  return prisma.application.findMany({
    where: status ? { status } : undefined,
    orderBy: { submittedAt: 'desc' },
    include: { applicant: true, reviewer: true },
  });
}

export async function getApplication(id: string) {
  return prisma.application.findUnique({
    where: { id },
    include: { applicant: true, reviewer: true },
  });
}

export async function decideApplication(id: string, status: 'accepted' | 'rejected' | 'trial', reviewerUserId: string) {
  return prisma.application.update({
    where: { id },
    data: { status, reviewerUserId, decidedAt: new Date() },
  });
}
