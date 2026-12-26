import type {
  Organization,
  Service,
  Ticket,
  User,
} from '../../generated/prisma/client.js';
import { UserRole } from '../../generated/prisma/enums.js';
import {
  TicketStatus,
  TicketStatusType,
} from '../../src/common/enums/ticket-status.enum.js';
import type { PrismaService } from '../../src/core/prisma/prisma.service.js';

export interface TicketQueueFixtureOptions {
  namePrefix: string;
  emailDomain: string;
  availability?: 'weekdays' | 'always_open';
  avgTime?: number;
  withSecondService?: boolean;
}

export interface TicketQueueFixture {
  organization: Organization;
  service: Service;
  secondService: Service | null;
  manager: User;
  admin: User;
  staff: User;
  secondStaff: User | null;
}

let sequence = 0;

function uniqueToken(): string {
  sequence += 1;
  return `${Date.now().toString(36)}${sequence}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

function uniquePhone(): string {
  return `08${Math.floor(Math.random() * 1_000_000_000)
    .toString()
    .padStart(9, '0')}`;
}

async function createUser(
  prisma: PrismaService,
  data: {
    name: string;
    email: string;
    role: UserRole;
    orgId: string;
    serviceId: string | null;
  },
): Promise<User> {
  return prisma.user.create({
    data: {
      ...data,
      phone: uniquePhone(),
      password: 'stored-hash',
      isVerified: true,
      isEmailVerified: true,
    },
  });
}

async function createService(
  prisma: PrismaService,
  data: {
    name: string;
    code: string;
    orgId: string;
    queuePrefix: string;
    avgTime: number;
  },
): Promise<Service> {
  return prisma.service.create({
    data: {
      name: data.name,
      description: `${data.name} description`,
      code: data.code,
      orgId: data.orgId,
      department: 'General',
      queuePrefix: data.queuePrefix,
      avgTime: data.avgTime,
      dailyCapacity: '50',
      maxQueueSize: '100',
      openingTime: '09:00',
      closingTime: '17:00',
      openingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    },
  });
}

export async function createOrganizationOnly(
  prisma: PrismaService,
  options: Pick<TicketQueueFixtureOptions, 'namePrefix' | 'emailDomain'>,
): Promise<Organization> {
  const token = uniqueToken();

  return prisma.organization.create({
    data: {
      name: `${options.namePrefix}${token}`,
      email: `org-${token}${options.emailDomain}`,
      phone: uniquePhone(),
      location: 'Lagos',
      availability: 'weekdays',
      openingTime: '09:00',
      closingTime: '17:00',
      orgCode: `Q${token.replace(/[^a-z0-9]/gi, '').slice(-7)}`.toUpperCase(),
    },
  });
}

export async function createTicketQueueFixture(
  prisma: PrismaService,
  options: TicketQueueFixtureOptions,
): Promise<TicketQueueFixture> {
  const token = uniqueToken();
  const availability = options.availability ?? 'weekdays';

  const organization = await prisma.organization.create({
    data: {
      name: `${options.namePrefix}${token}`,
      email: `org-${token}${options.emailDomain}`,
      phone: uniquePhone(),
      location: 'Lagos',
      availability,
      openingTime: availability === 'weekdays' ? '09:00' : null,
      closingTime: availability === 'weekdays' ? '17:00' : null,
      orgCode: `Q${token.replace(/[^a-z0-9]/gi, '').slice(-7)}`.toUpperCase(),
    },
  });

  const service = await createService(prisma, {
    name: `Primary Service ${token}`,
    code: `PRI-${token}`,
    orgId: organization.id,
    queuePrefix: 'PRI',
    avgTime: options.avgTime ?? 5,
  });

  const secondService = options.withSecondService
    ? await createService(prisma, {
        name: `Secondary Service ${token}`,
        code: `SEC-${token}`,
        orgId: organization.id,
        queuePrefix: 'SEC',
        avgTime: options.avgTime ?? 5,
      })
    : null;

  const manager = await createUser(prisma, {
    name: `Manager ${token}`,
    email: `manager-${token}${options.emailDomain}`,
    role: UserRole.MANAGER,
    orgId: organization.id,
    serviceId: null,
  });
  const admin = await createUser(prisma, {
    name: `Admin ${token}`,
    email: `admin-${token}${options.emailDomain}`,
    role: UserRole.ADMIN,
    orgId: organization.id,
    serviceId: null,
  });
  const staff = await createUser(prisma, {
    name: `Staff ${token}`,
    email: `staff-${token}${options.emailDomain}`,
    role: UserRole.STAFF,
    orgId: organization.id,
    serviceId: service.id,
  });
  const secondStaff = secondService
    ? await createUser(prisma, {
        name: `Second Staff ${token}`,
        email: `staff-two-${token}${options.emailDomain}`,
        role: UserRole.STAFF,
        orgId: organization.id,
        serviceId: secondService.id,
      })
    : null;

  return {
    organization,
    service,
    secondService,
    manager,
    admin,
    staff,
    secondStaff,
  };
}

export async function createTicketRecord(
  prisma: PrismaService,
  data: {
    orgId: string;
    serviceId: string;
    ticketNo: string;
    name?: string;
    phone?: string;
    status?: TicketStatusType;
    source?: string;
    handledByUser?: string | null;
    handledAt?: Date | null;
    completedAt?: Date | null;
    waitTime?: number | null;
    timeSpent?: number | null;
    createdAt?: Date;
  },
): Promise<Ticket> {
  return prisma.ticket.create({
    data: {
      name: data.name ?? 'QueueEase Customer',
      phone: data.phone ?? uniquePhone(),
      orgId: data.orgId,
      serviceId: data.serviceId,
      source: data.source ?? 'web',
      ticketNo: data.ticketNo,
      status: data.status ?? TicketStatus.PENDING,
      handledByUser: data.handledByUser ?? null,
      handledAt: data.handledAt ?? null,
      completedAt: data.completedAt ?? null,
      waitTime: data.waitTime ?? null,
      timeSpent: data.timeSpent ?? null,
      ...(data.createdAt ? { createdAt: data.createdAt } : {}),
    },
  });
}

export async function cleanupTicketQueueTestData(
  prisma: PrismaService,
  options: { namePrefix: string; emailDomain: string },
): Promise<void> {
  const organizations = await prisma.organization.findMany({
    where: { name: { startsWith: options.namePrefix } },
    select: { id: true },
  });
  const orgIds = organizations.map((organization) => organization.id);

  const users = await prisma.user.findMany({
    where: {
      OR: [
        { orgId: { in: orgIds } },
        { email: { endsWith: options.emailDomain } },
      ],
    },
    select: { id: true },
  });
  const userIds = users.map((user) => user.id);

  await prisma.ticket.deleteMany({
    where: {
      OR: [{ orgId: { in: orgIds } }, { handledByUser: { in: userIds } }],
    },
  });
  await prisma.queueRecord.deleteMany({ where: { orgId: { in: orgIds } } });
  await prisma.liveQueueBooking.deleteMany({
    where: { orgId: { in: orgIds } },
  });
  await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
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
}
