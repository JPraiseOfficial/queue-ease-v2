import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { AppService } from './app.service.js';
import { Public } from './common/decorators/public.decorator.js';

@ApiTags('Health')
@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @ApiOperation({
    summary: 'Health check',
    description: 'Returns a simple text response to confirm the API is running.',
  })
  @ApiResponse({
    status: 200,
    description: 'API is running.',
    schema: { type: 'string', example: 'Hello World!' },
  })
  @Public()
  @Get()
  getHello(): string {
    return this.appService.getHello();
  }
}
