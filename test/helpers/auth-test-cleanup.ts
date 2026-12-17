import type { PrismaService } from '../../src/core/prisma/prisma.service.js';

export interface AuthCleanupOptions {
  emailDomain: string;
  orgNamePrefix: string;
}

export async function cleanupAuthTestData(
  prisma: PrismaService,
  options: AuthCleanupOptions,
): Promise<void> {
  const users = await prisma.user.findMany({
    where: { email: { endsWith: options.emailDomain } },
    select: { id: true, orgId: true },
  });
  const userIds = users.map((user) => user.id);

  const organizations = await prisma.organization.findMany({
    where: {
      OR: [
        { id: { in: users.map((user) => user.orgId) } },
        { name: { startsWith: options.orgNamePrefix } },
      ],
    },
    select: { id: true },
  });
  const orgIds = organizations.map((organization) => organization.id);

  await prisma.refreshToken.deleteMany({
    where: { userId: { in: userIds } },
  });
  await prisma.ticket.deleteMany({
    where: {
      OR: [{ orgId: { in: orgIds } }, { handledByUser: { in: userIds } }],
    },
  });
  await prisma.queueRecord.deleteMany({ where: { orgId: { in: orgIds } } });
  await prisma.liveQueueBooking.deleteMany({
    where: { orgId: { in: orgIds } },
  });
  await prisma.user.deleteMany({
    where: {
      OR: [
        { id: { in: userIds } },
        { email: { endsWith: options.emailDomain } },
      ],
    },
  });
  await prisma.service.deleteMany({ where: { orgId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.passwordResetToken.deleteMany({
    where: { email: { endsWith: options.emailDomain } },
  });
}
