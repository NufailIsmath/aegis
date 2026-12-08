import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import type { AuthenticatedUser } from '@org/auth';
import { CurrentUser, RequirePermission } from '@org/auth';
import { BearerToken } from '../dossier/bearer-token.decorator.js';
import { AnalystService } from './analyst.service.js';
import { AskAnalystDto, AssessPatternsDto } from './dto/analyst.dto.js';

@Controller('analyst')
export class AnalystController {
  constructor(private readonly analystService: AnalystService) {}

  @RequirePermission('case:read')
  @Get('status')
  status() {
    return this.analystService.status();
  }

  @RequirePermission('case:read')
  @Post(':caseId/ask')
  @HttpCode(200)
  ask(
    @Param('caseId') caseId: string,
    @Body() dto: AskAnalystDto,
    @BearerToken() token: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analystService.ask(caseId, token, user, dto.messages, dto.webResearch ?? true);
  }

  @RequirePermission('case:read')
  @Post(':caseId/patterns')
  @HttpCode(200)
  assessPatterns(
    @Param('caseId') caseId: string,
    @Body() dto: AssessPatternsDto,
    @BearerToken() token: string,
    @CurrentUser() user: AuthenticatedUser,
  ) {
    return this.analystService.assessPatterns(caseId, token, user, dto.webResearch ?? true);
  }
}
