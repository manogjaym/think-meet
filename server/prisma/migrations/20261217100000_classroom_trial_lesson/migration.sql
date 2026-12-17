-- AlterTable
ALTER TABLE "User" ADD COLUMN "isGuest" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "LoginSession" ADD COLUMN "scopedLessonId" UUID;

-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN "isTrial" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "TrialLessonInvite" (
    "lessonId" UUID NOT NULL,
    "guestUserId" UUID NOT NULL,
    "guestName" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "tokenCiphertext" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TrialLessonInvite_pkey" PRIMARY KEY ("lessonId")
);

-- CreateIndex
CREATE INDEX "LoginSession_scopedLessonId_idx" ON "LoginSession"("scopedLessonId");

-- CreateIndex
CREATE UNIQUE INDEX "TrialLessonInvite_guestUserId_key" ON "TrialLessonInvite"("guestUserId");

-- CreateIndex
CREATE UNIQUE INDEX "TrialLessonInvite_tokenHash_key" ON "TrialLessonInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "TrialLessonInvite_expiresAt_idx" ON "TrialLessonInvite"("expiresAt");

-- AddForeignKey
ALTER TABLE "TrialLessonInvite" ADD CONSTRAINT "TrialLessonInvite_lessonId_fkey" FOREIGN KEY ("lessonId") REFERENCES "Lesson"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TrialLessonInvite" ADD CONSTRAINT "TrialLessonInvite_guestUserId_fkey" FOREIGN KEY ("guestUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
