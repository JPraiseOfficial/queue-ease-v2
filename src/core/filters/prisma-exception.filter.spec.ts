import { type ArgumentsHost, Logger } from '@nestjs/common';
import type { HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '../../../generated/prisma/client.js';
import { PrismaExceptionFilter } from './prisma-exception.filter.js';

function createFilter() {
  const adapter = {
    isHeadersSent: vi.fn().mockReturnValue(false),
    reply: vi.fn(),
    end: vi.fn(),
  };
  const filter = new PrismaExceptionFilter({
    httpAdapter: adapter,
  } as unknown as HttpAdapterHost);
  const response = {};
  const host = {
    getArgByIndex: vi.fn((index: number) =>
      index === 1 ? response : undefined,
    ),
  } as unknown as ArgumentsHost;

  return { filter, adapter, host, response };
}

function knownError(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('Prisma error', {
    code,
    clientVersion: 'test',
    meta,
  });
}

describe('PrismaExceptionFilter', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('maps P2002 on meta.target to a 409', () => {
    const { filter, adapter, host, response } = createFilter();

    filter.catch(knownError('P2002', { target: ['email'] }), host);

    expect(adapter.reply).toHaveBeenCalledWith(
      response,
      expect.objectContaining({
        statusCode: 409,
        message: 'A record with this email already exists',
      }),
      409,
    );
  });

  it('maps P2002 on adapter constraint fields to a 409', () => {
    const { filter, adapter, host, response } = createFilter();

    filter.catch(
      knownError('P2002', {
        driverAdapterError: {
          cause: { constraint: { fields: ['email', 'phone'] } },
        },
      }),
      host,
    );

    expect(adapter.reply).toHaveBeenCalledWith(
      response,
      expect.objectContaining({
        message: 'A record with this email, phone already exists',
      }),
      409,
    );
  });

  it('maps P2002 on an adapter constraint index to a 409', () => {
    const { filter, adapter, host, response } = createFilter();

    filter.catch(
      knownError('P2002', {
        modelName: 'User',
        driverAdapterError: {
          cause: { constraint: { index: 'User_email_key' } },
        },
      }),
      host,
    );

    expect(adapter.reply).toHaveBeenCalledWith(
      response,
      expect.objectContaining({
        message: 'A record with this email already exists',
      }),
      409,
    );
  });

  it('maps P2025 to a 404 using the model name', () => {
    const { filter, adapter, host, response } = createFilter();

    filter.catch(knownError('P2025', { modelName: 'Organization' }), host);

    expect(adapter.reply).toHaveBeenCalledWith(
      response,
      expect.objectContaining({
        statusCode: 404,
        message: 'Organization not found',
      }),
      404,
    );
  });

  it('delegates other Prisma codes to the base filter', () => {
    const { filter, adapter, host, response } = createFilter();

    filter.catch(knownError('P2003'), host);

    expect(adapter.reply).toHaveBeenCalledWith(
      response,
      expect.objectContaining({ statusCode: 500 }),
      500,
    );
  });
});
