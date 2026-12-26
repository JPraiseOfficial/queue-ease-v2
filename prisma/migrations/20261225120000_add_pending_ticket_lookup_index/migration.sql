-- CreateIndex
CREATE INDEX "idx_ticket_phone_name_pending" ON "Ticket"("phone", "name", "createdAt" ASC) WHERE (status = 'pending');
