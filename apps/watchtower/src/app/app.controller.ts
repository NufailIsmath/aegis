import { Controller, Get } from '@nestjs/common';
import { Public } from '@org/auth';

@Controller()
export class AppController {
  @Public()
  @Get('health')
  health() {
    return { status: 'ok', service: 'watchtower' };
  }
}
