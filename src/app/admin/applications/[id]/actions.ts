'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { decideApplication } from '@/lib/applications/service';
import { writeAudit } from '@/lib/audit/log';
import { prisma } from '@/lib/db/prisma';

export async function decide(id: string, status: 'accepted' | 'rejected' | 'trial') {
  const session = await auth();
  const discordId = (session as any)?.discordId as string | undefined;
  if (!discordId) redirect('/login');
  const roles = ((session as any)?.roles ?? []) as string[];
  if (!roles.includes('officer')) redirect('/403');

  const actor = await prisma.user.findUnique({ where: { discordId } });
  if (!actor) redirect('/login');

  const before = await prisma.application.findUnique({ where: { id } });
  await decideApplication(id, status, actor.id);
  await writeAudit({
    actorUserId: actor.id,
    action: `application.${status}`,
    targetType: 'application',
    targetId: id,
    diff: { before: { status: before?.status }, after: { status } },
  });
  revalidatePath('/admin/applications');
  revalidatePath(`/admin/applications/${id}`);
}
