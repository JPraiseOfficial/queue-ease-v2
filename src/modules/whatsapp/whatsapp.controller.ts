import {
  Controller,
  Body,
  ForbiddenException,
  Get,
  HttpCode,
  Logger,
  Post,
  Query,
} from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator.js';
import { WhatsAppWebhookDto } from './dto/whatsapp-webhook.dto.js';
import { WhatsAppService } from './whatsapp.service.js';

@Controller('whatsapp')
export class WhatsAppController {
  private readonly logger = new Logger(WhatsAppController.name);

  constructor(private readonly whatsappService: WhatsAppService) {}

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
  async handleWebhook(@Body() body: WhatsAppWebhookDto) {
    try {
      await this.whatsappService.handleWebhook(body);
    } catch (error) {
      this.logger.error(
        'Failed to process WhatsApp webhook payload',
        error instanceof Error ? error.stack : undefined,
      );
    }
    return 'OK';
  }
}
