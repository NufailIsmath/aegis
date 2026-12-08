import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { CaseMgmtClient } from '../case-mgmt-client.service.js';
import { PathfinderClient } from '../pathfinder-client.service.js';
import { DossierController } from './dossier.controller.js';
import { DossierService } from './dossier.service.js';

@Module({
  imports: [HttpModule],
  controllers: [DossierController],
  providers: [DossierService, CaseMgmtClient, PathfinderClient],
  exports: [DossierService],
})
export class DossierModule {}
