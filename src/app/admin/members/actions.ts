'use server';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { createCharacter, deactivateCharacter, updateCharacter } from '@/lib/characters/service';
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

export async function createCharacterAction(data: FormData) {
  const actor = await officer();
  const name = String(data.get('name') ?? '').trim();
  const className = String(data.get('className') ?? '').trim();
  const spec = String(data.get('spec') ?? '').trim();
  const role = String(data.get('role') ?? 'dps');
  const isMain = data.get('isMain') === 'on';
  if (!name || !className || !spec) return;
  const ch = await createCharacter({ name, className, spec, role, isMain });
  await writeAudit({ actorUserId: actor.id, action: 'character.create', targetType: 'character', targetId: ch.id, diff: { after: ch } });
  revalidatePath('/admin/members');
  revalidatePath('/roster');
}

export async function deactivateAction(id: string) {
  const actor = await officer();
  await deactivateCharacter(id);
  await writeAudit({ actorUserId: actor.id, action: 'character.deactivate', targetType: 'character', targetId: id });
  revalidatePath('/admin/members');
  revalidatePath('/roster');
}
