-- CreateEnum
CREATE TYPE "PaintKind" AS ENUM ('PIGMENT', 'BLACK', 'WHITE');

-- CreateTable
CREATE TABLE "PaintSwatch" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "kind" "PaintKind" NOT NULL DEFAULT 'PIGMENT',
    "strength" INTEGER NOT NULL DEFAULT 100,
    "color" TEXT NOT NULL,
    "rawColor" TEXT NOT NULL,
    "whiteColor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaintSwatch_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PaintSwatch_userId_createdAt_idx" ON "PaintSwatch"("userId", "createdAt");


-- Supabase exposes public tables through its API. Row level security with no policies
-- closes that route; the app connects through Prisma as the table owner and is unaffected.
ALTER TABLE "PaintSwatch" ENABLE ROW LEVEL SECURITY;
