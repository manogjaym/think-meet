-- AlterTable
ALTER TABLE "Lesson" ADD COLUMN     "privateStartedAt" TIMESTAMP(3),
ADD COLUMN     "privateStudentId" UUID;

-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "privateStudentId" UUID;
