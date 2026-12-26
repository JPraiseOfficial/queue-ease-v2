import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { ApiErrorResponseDto } from '../dto/api-error-response.dto.js';

const ERROR_DESCRIPTIONS: Record<number, string> = {
  400: 'Validation error or malformed request.',
  401: 'Missing, invalid, or expired access token.',
  403: 'Authenticated, but the user does not have the required role or access to this resource.',
  404: 'The requested resource was not found.',
  429: 'Too many requests. Retry after the period indicated by the Retry-After header.',
  409: 'A record with the same unique value already exists.',
  422: 'The requested ticket state transition is not allowed.',
  500: 'Unexpected server error.',
  502: 'An upstream service failed to respond correctly.',
  503: 'A dependent service is temporarily unavailable.',
};

export function ApiErrorResponses(...statuses: number[]) {
  return applyDecorators(
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: ERROR_DESCRIPTIONS[status] ?? 'Error response.',
        type: ApiErrorResponseDto,
      }),
    ),
  );
}
