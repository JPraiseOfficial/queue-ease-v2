import {
  type ArgumentsHost,
  Catch,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { BaseExceptionFilter, HttpAdapterHost } from '@nestjs/core';
import { Prisma } from '../../../generated/prisma/client.js';

@Catch(Prisma.PrismaClientKnownRequestError)
export class PrismaExceptionFilter extends BaseExceptionFilter {
  constructor(httpAdapterHost: HttpAdapterHost) {
    super(httpAdapterHost.httpAdapter);
  }

  catch(
    exception: Prisma.PrismaClientKnownRequestError,
    host: ArgumentsHost,
  ): void {
    if (exception.code === 'P2002') {
      super.catch(
        new ConflictException(
          `A record with this ${this.getField(exception)} already exists`,
        ),
        host,
      );
      return;
    }

    if (exception.code === 'P2025') {
      const modelName = exception.meta?.modelName;
      super.catch(
        new NotFoundException(
          typeof modelName === 'string'
            ? `${modelName} not found`
            : 'Record not found',
        ),
        host,
      );
      return;
    }

    super.catch(exception, host);
  }

  private getField(exception: Prisma.PrismaClientKnownRequestError): string {
    const meta = exception.meta ?? {};
    const target = meta.target;

    if (Array.isArray(target) && target.length > 0) {
      return target.join(', ');
    }

    if (typeof target === 'string' && target.length > 0) {
      return target;
    }

    const constraint = (
      meta.driverAdapterError as
        | { cause?: { constraint?: { fields?: string[]; index?: string } } }
        | undefined
    )?.cause?.constraint;

    if (constraint?.fields?.length) {
      return constraint.fields.join(', ');
    }

    if (constraint?.index) {
      return this.fieldFromIndex(constraint.index, meta.modelName);
    }

    return 'field';
  }

  private fieldFromIndex(index: string, modelName: unknown): string {
    const prefix = typeof modelName === 'string' ? `${modelName}_` : '';
    const field = index.startsWith(prefix)
      ? index.slice(prefix.length)
      : index;

    return field.replace(/_key$/, '').split('_').join(', ');
  }
}
