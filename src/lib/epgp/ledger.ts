import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db/prisma';
import type { CharacterStandings, LedgerEntryInput } from './types';
import { EpgpEntryType } from './types';

const MANUAL_ALLOWED_TYPES = new Set<string>([
  EpgpEntryType.Manual,
  EpgpEntryType.Reversal,
  EpgpEntryType.Loot,
  EpgpEntryType.EffortUtility,
]);

/**
 * Single chokepoint for EPGP ledger writes.
 * - reason required
 * - automated entries require idempotencyKey; officer/manual entries require createdByUserId
 *   (types in MANUAL_ALLOWED_TYPES skip this check, e.g. officer-triggered loot awards)
 * - duplicate idempotencyKey → no-op, returns existing row
 */
export async function writeEntry(input: LedgerEntryInput) {
  if (!input.reason || input.reason.trim().length === 0) {
    throw new Error('ledger.writeEntry: reason is required');
  }
  const isManualAllowed = MANUAL_ALLOWED_TYPES.has(input.type);
  const hasOfficer = !!input.createdByUserId;
  const hasKey = !!input.idempotencyKey;
  if (!isManualAllowed && !hasOfficer && !hasKey) {
    throw new Error(
      'ledger.writeEntry: automated entries require idempotencyKey or createdByUserId',
    );
  }

  if (hasKey) {
    const existing = await prisma.epgpEntry.findUnique({
      where: { idempotencyKey: input.idempotencyKey! },
    });
    if (existing) return existing;
  }

  try {
    return await prisma.epgpEntry.create({
      data: {
        characterId:     input.characterId,
        raidId:          input.raidId ?? null,
        type:            input.type,
        epDelta:         input.epDelta,
        gpDelta:         input.gpDelta,
        reason:          input.reason.trim(),
        createdByUserId: input.createdByUserId ?? null,
        sourceRef:       input.sourceRef ?? null,
        metadata:        (input.metadata ?? Prisma.JsonNull) as Prisma.InputJsonValue,
        idempotencyKey:  input.idempotencyKey ?? null,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002' && hasKey) {
      const existing = await prisma.epgpEntry.findUnique({
        where: { idempotencyKey: input.idempotencyKey! },
      });
      if (existing) return existing;
    }
    throw err;
  }
}

export async function readStandings(): Promise<CharacterStandings[]> {
  const rows = await prisma.epgpEntry.groupBy({
    by: ['characterId'],
    _sum: { epDelta: true, gpDelta: true },
  });
  return rows.map(r => {
    const ep = r._sum.epDelta ?? 0;
    const gp = r._sum.gpDelta ?? 0;
    return {
      characterId: r.characterId,
      ep, gp,
      pr: gp > 0 ? ep / gp : null,
    };
  });
}
