'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { setSetting } from '@/lib/settings/store';
import { writeAudit } from '@/lib/audit/log';
import { prisma } from '@/lib/db/prisma';

async function officer() {
  const session = await auth();
  const discordId = (session as any)?.discordId as string | undefined;
  if (!discordId) redirect('/login');
  const roles = ((session as any)?.roles ?? []) as string[];
  if (!roles.includes('officer')) redirect('/403');
  const actor = await prisma.user.findUnique({ where: { discordId } });
  if (!actor) redirect('/login');
  return actor;
}

export async function saveSettingsAction(data: FormData) {
  const actor = await officer();
  const keys = [
    'about.rulesMarkdown', 'about.scheduleMarkdown',
  ];
  const diff: Record<string, string> = {};
  for (const k of keys) {
    const v = data.get(k);
    if (typeof v === 'string') { await setSetting(k, v); diff[k] = v; }
  }
  await writeAudit({ actorUserId: actor.id, action: 'settings.update', targetType: 'settings', targetId: 'global', diff });
  revalidatePath('/about');
  revalidatePath('/admin/settings');
}
