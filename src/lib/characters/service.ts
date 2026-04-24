import { prisma } from '@/lib/db/prisma';

export async function listActiveCharacters() {
  return prisma.character.findMany({
    where: { active: true },
    orderBy: [{ name: 'asc' }],
    include: { owner: true },
  });
}

export async function listAllCharacters() {
  return prisma.character.findMany({ orderBy: [{ active: 'desc' }, { name: 'asc' }], include: { owner: true } });
}

export interface CharInput {
  name: string; className: string; spec: string; role: string;
  isMain?: boolean; active?: boolean; ownerUserId?: string | null;
}
export async function createCharacter(i: CharInput) {
  return prisma.character.create({
    data: {
      name: i.name, class: i.className, spec: i.spec, role: i.role,
      isMain: i.isMain ?? false, active: i.active ?? true, ownerUserId: i.ownerUserId ?? null,
    },
  });
}
export async function updateCharacter(id: string, i: Partial<CharInput>) {
  return prisma.character.update({
    where: { id },
    data: {
      ...(i.name !== undefined && { name: i.name }),
      ...(i.className !== undefined && { class: i.className }),
      ...(i.spec !== undefined && { spec: i.spec }),
      ...(i.role !== undefined && { role: i.role }),
      ...(i.isMain !== undefined && { isMain: i.isMain }),
      ...(i.active !== undefined && { active: i.active }),
      ...(i.ownerUserId !== undefined && { ownerUserId: i.ownerUserId }),
    },
  });
}
export async function deactivateCharacter(id: string) {
  return prisma.character.update({ where: { id }, data: { active: false } });
}
