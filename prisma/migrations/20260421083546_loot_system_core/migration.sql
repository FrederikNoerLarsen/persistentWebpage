-- CreateTable
CREATE TABLE "Tier" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Tier_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemPrice" (
    "id" TEXT NOT NULL,
    "tierId" TEXT NOT NULL,
    "itemId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "ilvl" INTEGER NOT NULL,
    "slot" TEXT NOT NULL,
    "quality" INTEGER NOT NULL,
    "mainspecGp" INTEGER NOT NULL,
    "trialRestricted" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "updatedByUserId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ItemPrice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Raid" (
    "id" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "zone" TEXT NOT NULL,
    "tierId" TEXT,
    "raidHelperEventId" TEXT,
    "wclReportCode" TEXT,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Raid_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RaidSignup" (
    "id" TEXT NOT NULL,
    "raidId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RaidSignup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EpgpEntry" (
    "id" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "raidId" TEXT,
    "type" TEXT NOT NULL,
    "epDelta" INTEGER NOT NULL DEFAULT 0,
    "gpDelta" INTEGER NOT NULL DEFAULT 0,
    "reason" TEXT NOT NULL,
    "createdByUserId" TEXT,
    "sourceRef" TEXT,
    "metadata" JSONB,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EpgpEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WclReportCache" (
    "code" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "raw" JSONB NOT NULL,

    CONSTRAINT "WclReportCache_pkey" PRIMARY KEY ("code")
);

-- CreateIndex
CREATE UNIQUE INDEX "Tier_name_key" ON "Tier"("name");

-- CreateIndex
CREATE INDEX "ItemPrice_tierId_idx" ON "ItemPrice"("tierId");

-- CreateIndex
CREATE UNIQUE INDEX "ItemPrice_tierId_itemId_key" ON "ItemPrice"("tierId", "itemId");

-- CreateIndex
CREATE UNIQUE INDEX "Raid_raidHelperEventId_key" ON "Raid"("raidHelperEventId");

-- CreateIndex
CREATE UNIQUE INDEX "Raid_wclReportCode_key" ON "Raid"("wclReportCode");

-- CreateIndex
CREATE INDEX "Raid_date_idx" ON "Raid"("date");

-- CreateIndex
CREATE INDEX "Raid_tierId_idx" ON "Raid"("tierId");

-- CreateIndex
CREATE INDEX "RaidSignup_raidId_idx" ON "RaidSignup"("raidId");

-- CreateIndex
CREATE INDEX "RaidSignup_characterId_idx" ON "RaidSignup"("characterId");

-- CreateIndex
CREATE UNIQUE INDEX "RaidSignup_raidId_characterId_key" ON "RaidSignup"("raidId", "characterId");

-- CreateIndex
CREATE UNIQUE INDEX "EpgpEntry_idempotencyKey_key" ON "EpgpEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "EpgpEntry_characterId_idx" ON "EpgpEntry"("characterId");

-- CreateIndex
CREATE INDEX "EpgpEntry_raidId_idx" ON "EpgpEntry"("raidId");

-- CreateIndex
CREATE INDEX "EpgpEntry_type_idx" ON "EpgpEntry"("type");

-- CreateIndex
CREATE INDEX "EpgpEntry_createdAt_idx" ON "EpgpEntry"("createdAt");

-- AddForeignKey
ALTER TABLE "ItemPrice" ADD CONSTRAINT "ItemPrice_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "Tier"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Raid" ADD CONSTRAINT "Raid_tierId_fkey" FOREIGN KEY ("tierId") REFERENCES "Tier"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidSignup" ADD CONSTRAINT "RaidSignup_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RaidSignup" ADD CONSTRAINT "RaidSignup_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EpgpEntry" ADD CONSTRAINT "EpgpEntry_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EpgpEntry" ADD CONSTRAINT "EpgpEntry_raidId_fkey" FOREIGN KEY ("raidId") REFERENCES "Raid"("id") ON DELETE SET NULL ON UPDATE CASCADE;
