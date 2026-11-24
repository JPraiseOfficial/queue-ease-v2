ALTER TABLE "Staff" RENAME TO "User";
ALTER TABLE "Ticket" RENAME COLUMN "handledByStaff" TO "handledByUser";

ALTER TABLE "User" RENAME CONSTRAINT "Staff_pkey" TO "User_pkey";
ALTER TABLE "User" RENAME CONSTRAINT "Staff_orgId_fkey" TO "User_orgId_fkey";
ALTER TABLE "User" RENAME CONSTRAINT "Staff_serviceId_fkey" TO "User_serviceId_fkey";
ALTER TABLE "Ticket" RENAME CONSTRAINT "Ticket_handledByStaff_fkey" TO "Ticket_handledByUser_fkey";

ALTER INDEX "Staff_email_key" RENAME TO "User_email_key";
