import { prisma } from '../src/lib/db/prisma';

async function main() {
  await prisma.auditLog.deleteMany();
  await prisma.application.deleteMany();
  await prisma.character.deleteMany();
  await prisma.user.deleteMany();
  await prisma.setting.deleteMany();

  const officer = await prisma.user.create({ data: { discordId: 'dev-officer', displayName: 'Dev Officer', discordRoles: ['officer'] } });
  const approved = await prisma.user.create({ data: { discordId: 'dev-approved', displayName: 'Dev Approved', discordRoles: ['approved'] } });
  const applicant = await prisma.user.create({ data: { discordId: 'dev-applicant', displayName: 'Dev Applicant' } });

  await prisma.character.createMany({ data: [
    { name: 'Officerella', class: 'Priest', spec: 'Holy', role: 'healer', ownerUserId: officer.id, isMain: true },
    { name: 'Approvinator', class: 'Warrior', spec: 'Fury', role: 'dps', ownerUserId: approved.id, isMain: true },
  ]});

  await prisma.application.create({ data: {
    applicantUserId: applicant.id,
    charName: 'Thrallina', class: 'Shaman', spec: 'Enhancement', role: 'dps',
    answers: { experience: 'Cleared AQ40 on private realm', availability: 'Wed/Sun 20-23', computer: 'Fiber, stable', why: 'Persistent name fits my playstyle', other: '' },
    status: 'pending',
  }});

  await prisma.setting.createMany({ data: [
    { key: 'home.heroText', value: 'Persistent — Horde, EU, Classic+' },
    { key: 'home.recruitmentStatus', value: 'Open to exceptional applicants of any role' },
    { key: 'progression.tierName', value: 'Classic+ Tier 1' },
    { key: 'progression.summary', value: 'Awaiting Classic+ launch' },
  ]});

  console.log('Seeded.');
}
main().finally(() => prisma.$disconnect());
