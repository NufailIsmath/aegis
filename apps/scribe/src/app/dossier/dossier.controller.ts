import { Controller, Param, Post } from '@nestjs/common';
import { RequirePermission } from '@org/auth';
import { BearerToken } from './bearer-token.decorator.js';
import { DossierService } from './dossier.service.js';

@Controller('dossier')
export class DossierController {
  constructor(private readonly dossierService: DossierService) {}

  @RequirePermission('export:dossier')
  @Post(':caseId/generate')
  generate(@Param('caseId') caseId: string, @BearerToken() token: string) {
    return this.dossierService.generate(caseId, token);
  }
}
