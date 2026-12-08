import { BadRequestException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { AuthenticatedUser } from '@org/auth';
import { DossierService } from '../dossier/dossier.service.js';
import { AnalystAnswer, ChatTurn, LLM_PROVIDER, LlmProvider, PatternAssessment } from './analyst.types.js';
import { buildCaseContext, CaseContext } from './case-context.js';
import { ANALYST_INSTRUCTIONS, PATTERN_TASK } from './prompts.js';

export interface AnalystStatus {
  enabled: boolean;
  provider: string | null;
  model: string | null;
  externalEgress: boolean;
  webResearchAvailable: boolean;
}

type WithCaseFacts<T> = T & { dataGaps: string[]; stats: CaseContext['stats'] };

/**
 * Plan §8 step 3: an LLM reasoning over the same deterministic CaseExport
 * the dossier is built from. Q&A and typology matching share one prompt
 * and one case-context rendering so answers stay consistent across both.
 */
@Injectable()
export class AnalystService {
  private readonly logger = new Logger(AnalystService.name);

  constructor(
    private readonly dossierService: DossierService,
    @Inject(LLM_PROVIDER) private readonly provider: LlmProvider | null,
  ) {}

  status(): AnalystStatus {
    return {
      enabled: this.provider != null,
      provider: this.provider?.id ?? null,
      model: this.provider?.model ?? null,
      externalEgress: this.provider?.externalEgress ?? false,
      webResearchAvailable: this.provider?.supportsWebResearch ?? false,
    };
  }

  async ask(
    caseId: string,
    bearerToken: string,
    user: AuthenticatedUser,
    history: ChatTurn[],
    webResearch: boolean,
  ): Promise<WithCaseFacts<AnalystAnswer>> {
    const provider = this.requireProvider();
    if (history[history.length - 1]?.role !== 'user') {
      throw new BadRequestException('The last message must be the question from the user.');
    }
    const context = await this.loadContext(caseId, bearerToken);
    this.logUse('ask', caseId, user, provider, webResearch);

    const answer = await provider.ask({
      instructions: ANALYST_INSTRUCTIONS,
      caseContext: context.text,
      webResearch,
      history,
    });
    return { ...answer, dataGaps: context.dataGaps, stats: context.stats };
  }

  async assessPatterns(
    caseId: string,
    bearerToken: string,
    user: AuthenticatedUser,
    webResearch: boolean,
  ): Promise<WithCaseFacts<PatternAssessment>> {
    const provider = this.requireProvider();
    const context = await this.loadContext(caseId, bearerToken);
    this.logUse('patterns', caseId, user, provider, webResearch);

    const assessment = await provider.assessPatterns({
      instructions: ANALYST_INSTRUCTIONS,
      caseContext: context.text,
      webResearch,
      task: PATTERN_TASK,
    });
    return { ...assessment, dataGaps: context.dataGaps, stats: context.stats };
  }

  private async loadContext(caseId: string, bearerToken: string): Promise<CaseContext> {
    const { investigationCase, caseExport } = await this.dossierService.loadCase(caseId, bearerToken);
    return buildCaseContext(investigationCase, caseExport);
  }

  private requireProvider(): LlmProvider {
    if (!this.provider) {
      throw new ServiceUnavailableException('AI analyst is disabled (ANALYST_LLM_PROVIDER=none).');
    }
    return this.provider;
  }

  /** Scribe has no audit table yet, so at minimum record who sent which
   * case to which provider - this is data leaving the service. */
  private logUse(kind: string, caseId: string, user: AuthenticatedUser, provider: LlmProvider, web: boolean): void {
    this.logger.log(
      `analyst.${kind} case=${caseId} user=${user.userId} agency=${user.agencyId} ` +
        `provider=${provider.id} model=${provider.model} egress=${provider.externalEgress} web=${web}`,
    );
  }
}
