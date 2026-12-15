-- classroom.schedule: lessons created together by one repeat schedule share a series id.
ALTER TABLE "Lesson" ADD COLUMN "seriesId" UUID;
CREATE INDEX "Lesson_seriesId_startsAt_idx" ON "Lesson"("seriesId", "startsAt");
