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
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { Public } from '../../common/decorators/public.decorator.js';
import type { EnvConfig } from '../../core/config/configuration.js';
import { WhatsAppService } from './whatsapp.service.js';

@Controller('whatsapp')
export class WhatsAppController {
  constructor(
    private readonly whatsappService: WhatsAppService,
    private readonly config: ConfigService<EnvConfig, true>,
  ) {}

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

  @Post('webhook')
  @Public()
  @HttpCode(200)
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
