-- classroom.homework: photos submitted together share a submission id and page order; a teacher's marking keeps its
-- strokes and may stay a draft. A homework shown in a lesson is turned into a hidden PDF material.
ALTER TABLE "ClassNoteImage" ADD COLUMN "submissionId" UUID;
ALTER TABLE "ClassNoteImage" ADD COLUMN "page" INTEGER;
ALTER TABLE "ClassNoteImage" ADD COLUMN "draft" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ClassNoteImage" ADD COLUMN "strokes" JSONB;
CREATE INDEX "ClassNoteImage_submissionId_idx" ON "ClassNoteImage"("submissionId");
ALTER TABLE "Material" ADD COLUMN "homeworkId" UUID;
CREATE UNIQUE INDEX "Material_homeworkId_key" ON "Material"("homeworkId");
