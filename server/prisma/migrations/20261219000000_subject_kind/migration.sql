CREATE TYPE "SubjectKind" AS ENUM ('paper', 'digital');

ALTER TABLE "TeacherSubject" ADD COLUMN "kind" "SubjectKind" NOT NULL DEFAULT 'paper';

UPDATE "TeacherSubject" SET "kind" = 'digital' WHERE "name" IN ('수학', '국어', '영어', '한자', '올백');
