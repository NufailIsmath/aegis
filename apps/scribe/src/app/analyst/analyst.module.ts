import { Logger, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DossierModule } from '../dossier/dossier.module.js';
import { AnalystController } from './analyst.controller.js';
import { AnalystService } from './analyst.service.js';
import { LLM_PROVIDER, LlmProvider } from './analyst.types.js';
import { AnthropicLlmProvider } from './anthropic-llm.provider.js';

/** ANALYST_LLM_PROVIDER picks the backend: "anthropic" (default) or "none".
 * A self-hosted provider for the closed deployment registers here too. */
function createProvider(config: ConfigService): LlmProvider | null {
  const provider = config.get<string>('ANALYST_LLM_PROVIDER', 'anthropic');
  switch (provider) {
    case 'anthropic':
      return new AnthropicLlmProvider({
        apiKey: config.get<string>('ANTHROPIC_API_KEY') || undefined,
        model: config.get<string>('ANALYST_MODEL', 'claude-opus-5'),
        webResearch: config.get<string>('ANALYST_WEB_RESEARCH', 'true') !== 'false',
      });
    case 'none':
      return null;
    default:
      new Logger('AnalystModule').warn(`Unknown ANALYST_LLM_PROVIDER "${provider}" - AI analyst disabled`);
      return null;
  }
}

@Module({
  imports: [DossierModule],
  controllers: [AnalystController],
  providers: [
    AnalystService,
    { provide: LLM_PROVIDER, inject: [ConfigService], useFactory: createProvider },
  ],
})
export class AnalystModule {}
