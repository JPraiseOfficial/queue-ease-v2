import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  Controller,
  ForbiddenException,
  Get,
  Headers,
  HttpCode,
  Post,
  Query,
  Req,
  UnauthorizedException,
  type RawBodyRequest,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import type { EnvConfig } from '../../core/config/configuration.js';
import { WhatsAppService } from './whatsapp.service.js';
import { ApiErrorResponseDto } from '../../core/swagger/dto/api-error-response.dto.js';
import { SkipThrottle } from '@nestjs/throttler';
import { RATE_LIMIT_SKIP_POLICIES } from '../../core/rate-limit/rate-limit.policies.js';

@ApiTags('WhatsApp')
@Controller('whatsapp')
export class WhatsAppController {
  constructor(
    private readonly whatsappService: WhatsAppService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

  @ApiOperation({
    summary: 'Verify the WhatsApp webhook',
    description:
      'Meta calls this endpoint during webhook setup. The verify token must match WHATSAPP_VERIFY_TOKEN; the challenge is echoed back on success.',
  })
  @ApiQuery({
    name: 'hub.mode',
    required: true,
    type: String,
    example: 'subscribe',
  })
  @ApiQuery({
    name: 'hub.verify_token',
    required: true,
    type: String,
    description: 'Must match WHATSAPP_VERIFY_TOKEN.',
  })
  @ApiQuery({
    name: 'hub.challenge',
    required: true,
    type: String,
  })
  @ApiResponse({
    status: 200,
    description: 'Webhook verified. The challenge value is returned as plain text.',
    schema: { type: 'string', example: '1158201444' },
  })
  @ApiResponse({
    status: 403,
    description: 'Verification failed.',
    type: ApiErrorResponseDto,
  })
  @Get('webhook')
  @Public()
  async verifyWebhook(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token') token?: string,
    @Query('hub.challenge') challenge?: string,
  ) {
    const verified = await this.whatsappService.verifyWebhook(
      mode,
      token,
      challenge,
    );
    if (verified === null) {
      throw new ForbiddenException('Verification failed');
    }
    return verified;
  }

  @ApiOperation({
    summary: 'Handle incoming WhatsApp messages',
    description:
      'Validates the X-Hub-Signature-256 header against the raw request body, then enqueues the message for the WhatsApp BullMQ consumer. Always returns OK for valid payloads.',
  })
  @ApiHeader({
    name: 'x-hub-signature-256',
    required: true,
    description: 'Meta webhook signature in the format sha256=<hex digest>.',
  })
  @ApiResponse({
    status: 200,
    description: 'Webhook accepted. Returns OK as plain text.',
    schema: { type: 'string', example: 'OK' },
  })
  @ApiResponse({
    status: 401,
    description: 'Invalid webhook signature.',
    type: ApiErrorResponseDto,
  })
  @Post('webhook')
  @Public()
  @HttpCode(200)
  @SkipThrottle(RATE_LIMIT_SKIP_POLICIES.whatsappWebhook)
  handleWebhook(
    @Headers('x-hub-signature-256') signature: string | undefined,
    @Req() request: RawBodyRequest<Request>,
  ): Promise<string> {
    if (!this.isValidSignature(request.rawBody, signature)) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    return this.whatsappService.handleWebhook(request.body);
  }

  private isValidSignature(
    rawBody: Buffer | undefined,
    signature: string | undefined,
  ): boolean {
    if (!rawBody || !signature) return false;

    const secret = this.config.get('whatsapp.appSecret', { infer: true });
    if (!secret) return false;

    const [scheme, digest] = signature.split('=');
    if (scheme !== 'sha256' || !digest) return false;

    const expected = createHmac('sha256', secret).update(rawBody).digest();
    const received = Buffer.from(digest, 'hex');
    return (
      expected.length === received.length && timingSafeEqual(expected, received)
    );
  }
}
