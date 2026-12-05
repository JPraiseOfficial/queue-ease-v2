/*
  Warnings:

  - You are about to drop the `QueueHourlyMetric` table. If the table is not empty, all the data it contains will be lost.
  - A unique constraint covering the columns `[phone]` on the table `User` will be added. If there are existing duplicate values, this will fail.

*/
-- DropForeignKey
ALTER TABLE "QueueHourlyMetric" DROP CONSTRAINT "QueueHourlyMetric_orgId_fkey";

-- DropIndex
DROP INDEX "idx_org_service_completed_tickets_today";

-- DropTable
DROP TABLE "QueueHourlyMetric";

-- CreateIndex
CREATE INDEX "idx_org_service_completed_tickets_today" ON "Ticket"("orgId", "serviceId", "createdAt" DESC) WHERE (status IN ('served', 'no_show'));

-- CreateIndex
CREATE UNIQUE INDEX "User_phone_key" ON "User"("phone");
