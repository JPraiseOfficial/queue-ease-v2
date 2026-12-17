export type MockFn = ReturnType<typeof vi.fn>;

export type PrismaMock = {
  $transaction: MockFn;
  user: {
    findUnique: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    update: MockFn;
    delete: MockFn;
  };
  organization: {
    findUnique: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    update: MockFn;
    delete: MockFn;
  };
  service: {
    findUnique: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    update: MockFn;
    delete: MockFn;
  };
  ticket: {
    findUnique: MockFn;
    findUniqueOrThrow: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    update: MockFn;
    updateMany: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
    count: MockFn;
    groupBy: MockFn;
  };
  queueRecord: {
    findUnique: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    create: MockFn;
    update: MockFn;
    updateMany: MockFn;
    upsert: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
  };
  liveQueueBooking: {
    create: MockFn;
    findMany: MockFn;
    deleteMany: MockFn;
  };
  passwordResetToken: {
    findFirst: MockFn;
    findUnique: MockFn;
    upsert: MockFn;
    create: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
  };
  refreshToken: {
    create: MockFn;
    findUnique: MockFn;
    findFirst: MockFn;
    findMany: MockFn;
    update: MockFn;
    updateMany: MockFn;
    delete: MockFn;
    deleteMany: MockFn;
  };
};

export function createPrismaMock(): PrismaMock {
  return {
    $transaction: vi.fn(),
    user: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    organization: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    service: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    ticket: {
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
      count: vi.fn(),
      groupBy: vi.fn(),
    },
    queueRecord: {
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      upsert: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    liveQueueBooking: {
      create: vi.fn(),
      findMany: vi.fn(),
      deleteMany: vi.fn(),
    },
    passwordResetToken: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      upsert: vi.fn(),
      create: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
    refreshToken: {
      create: vi.fn(),
      findUnique: vi.fn(),
      findFirst: vi.fn(),
      findMany: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      delete: vi.fn(),
      deleteMany: vi.fn(),
    },
  };
}
