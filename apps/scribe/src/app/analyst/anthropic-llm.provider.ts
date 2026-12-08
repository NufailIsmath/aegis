import {
  BadGatewayException,
  HttpException,
  HttpStatus,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import Anthropic from '@anthropic-ai/sdk';
import {
  AnalystAnswer,
  ChatTurn,
  LlmProvider,
  LlmRequest,
  PATTERN_REPORT_JSON_SCHEMA,
  PatternAssessment,
  PatternReportSchema,
  WebSource,
} from './analyst.types.js';

type BetaMessage = Anthropic.Beta.BetaMessage;
type BetaMessageParam = Anthropic.Beta.BetaMessageParam;
type BetaToolUnion = Anthropic.Beta.BetaToolUnion;

const REPORT_TOOL = 'report_pattern_assessment';
/** Server-side web search can pause a long turn; each resume is one round. */
const MAX_PAUSE_RESUMES = 5;

export interface AnthropicProviderOptions {
  apiKey?: string;
  model: string;
  webResearch: boolean;
}

/**
 * Claude-backed analyst. Case data leaves the perimeter (externalEgress), so
 * this is the dev/connected-deployment provider; the closed deployment swaps
 * in a self-hosted LlmProvider via ANALYST_LLM_PROVIDER.
 */
export class AnthropicLlmProvider implements LlmProvider {
  readonly id = 'anthropic';
  readonly externalEgress = true;
  readonly model: string;
  readonly supportsWebResearch: boolean;

  private readonly logger = new Logger(AnthropicLlmProvider.name);
  private readonly client: Anthropic;

  constructor(options: AnthropicProviderOptions) {
    // No apiKey falls through to the SDK's own resolution
    // (ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / `ant auth login` profile).
    this.client = options.apiKey ? new Anthropic({ apiKey: options.apiKey }) : new Anthropic();
    this.model = options.model;
    this.supportsWebResearch = options.webResearch;
  }

  async ask(request: LlmRequest & { history: ChatTurn[] }): Promise<AnalystAnswer> {
    const messages: BetaMessageParam[] = request.history.map((t) => ({
      role: t.role,
      content: t.content,
    }));
    const { responses, final } = await this.run(request, messages, this.webTools(request, 5));

    if (final.stop_reason === 'refusal') {
      return {
        answer:
          'The model declined to answer this question. ' +
          (final.stop_details?.explanation ?? 'Try rephrasing it around the case evidence.'),
        sources: [],
        webSearchCount: countSearches(responses),
        model: final.model,
        refused: true,
      };
    }

    let answer = final.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('')
      .trim();
    if (final.stop_reason === 'max_tokens') {
      answer += '\n\n_(The answer was cut off at the length limit. Ask a narrower follow-up to continue.)_';
    }

    return {
      answer: answer || 'The model returned no text.',
      sources: collectSources(responses),
      webSearchCount: countSearches(responses),
      model: final.model,
      refused: false,
    };
  }

  async assessPatterns(request: LlmRequest & { task: string }): Promise<PatternAssessment> {
    const reportTool: Anthropic.Beta.BetaTool = {
      name: REPORT_TOOL,
      description:
        'Submit the final typology assessment for this case. Call exactly once, after any research, covering every library typology.',
      input_schema: PATTERN_REPORT_JSON_SCHEMA as unknown as Anthropic.Beta.BetaTool.InputSchema,
      strict: true,
      eager_input_streaming: true,
    };
    const tools = [...this.webTools(request, 8), reportTool];
    const messages: BetaMessageParam[] = [{ role: 'user', content: request.task }];

    let { responses, final } = await this.run(request, messages, tools);
    let reportCall = findToolUse(final);

    if (!reportCall && final.stop_reason === 'end_turn') {
      // The model occasionally writes the assessment as prose instead of
      // calling the tool - one nudge on the same conversation recovers it.
      messages.push({ role: 'assistant', content: final.content });
      messages.push({ role: 'user', content: `Now call ${REPORT_TOOL} with your complete assessment.` });
      const retry = await this.run(request, messages, [reportTool]);
      responses = [...responses, ...retry.responses];
      final = retry.final;
      reportCall = findToolUse(final);
    }

    if (final.stop_reason === 'refusal') {
      throw new HttpException(
        `The model declined the assessment: ${final.stop_details?.explanation ?? 'no explanation given'}`,
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (final.stop_reason === 'max_tokens') {
      throw new BadGatewayException('The assessment hit the output length limit before completing.');
    }
    if (!reportCall) {
      throw new BadGatewayException('The model did not return a structured assessment.');
    }

    // eager_input_streaming skips server-side coercion, so validate here.
    const parsed = PatternReportSchema.safeParse(reportCall.input);
    if (!parsed.success) {
      this.logger.warn(`Invalid pattern report from model: ${parsed.error.message}`);
      throw new BadGatewayException('The model returned a malformed assessment. Please retry.');
    }

    return {
      ...parsed.data,
      sources: collectSources(responses),
      webSearchCount: countSearches(responses),
      model: final.model,
    };
  }

  private webTools(request: LlmRequest, maxUses: number): BetaToolUnion[] {
    return request.webResearch && this.supportsWebResearch
      ? [{ type: 'web_search_20260209', name: 'web_search', max_uses: maxUses }]
      : [];
  }

  /** One logical turn: streams (long outputs would otherwise risk HTTP
   * timeouts) and resumes server-tool pauses until the model finishes. */
  private async run(
    request: LlmRequest,
    messages: BetaMessageParam[],
    tools: BetaToolUnion[],
  ): Promise<{ responses: BetaMessage[]; final: BetaMessage }> {
    const system: Anthropic.Beta.BetaTextBlockParam[] = [
      { type: 'text', text: request.instructions },
      // Case data changes per case, instructions never do - one breakpoint
      // after the case block caches both across a conversation's turns.
      { type: 'text', text: `# CASE DATA\n\n${request.caseContext}`, cache_control: { type: 'ephemeral' } },
    ];
    const conversation = [...messages];
    const responses: BetaMessage[] = [];

    try {
      for (let round = 0; round <= MAX_PAUSE_RESUMES; round++) {
        const response = await this.client.beta.messages
          .stream({
            model: this.model,
            max_tokens: 32000,
            thinking: { type: 'adaptive' },
            output_config: { effort: 'high' },
            // Policy declines are retried server-side on Anthropic's
            // recommended fallback model instead of failing the request.
            betas: ['server-side-fallback-2026-07-01'],
            fallbacks: 'default',
            system,
            messages: conversation,
            ...(tools.length ? { tools } : {}),
          })
          .finalMessage();
        responses.push(response);
        if (response.stop_reason !== 'pause_turn') return { responses, final: response };
        conversation.push({ role: 'assistant', content: response.content });
      }
      throw new BadGatewayException('Web research did not finish in time. Try again or turn web research off.');
    } catch (err) {
      throw this.toHttpError(err);
    }
  }

  private toHttpError(err: unknown): unknown {
    if (err instanceof HttpException) return err;
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      return new ServiceUnavailableException(
        'AI analyst is not configured: the Anthropic credentials are missing or invalid. Set ANTHROPIC_API_KEY for the scribe service.',
      );
    }
    if (err instanceof Anthropic.RateLimitError) {
      return new HttpException('AI analyst is rate limited. Wait a moment and try again.', HttpStatus.TOO_MANY_REQUESTS);
    }
    if (err instanceof Anthropic.BadRequestError) {
      this.logger.error(`Anthropic rejected the request: ${err.message}`);
      return new BadGatewayException(`The AI provider rejected the request: ${err.message}`);
    }
    if (err instanceof Anthropic.APIError) {
      this.logger.error(`Anthropic API error ${err.status}: ${err.message}`);
      return new BadGatewayException('The AI provider is unavailable right now. Try again shortly.');
    }
    if (err instanceof Error && /credential|api key|apiKey|auth/i.test(err.message)) {
      return new ServiceUnavailableException(
        'AI analyst is not configured: no Anthropic credentials found. Set ANTHROPIC_API_KEY for the scribe service.',
      );
    }
    return err;
  }
}

function findToolUse(message: BetaMessage): Anthropic.Beta.BetaToolUseBlock | undefined {
  return message.content.find(
    (b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use' && b.name === REPORT_TOOL,
  );
}

function countSearches(responses: BetaMessage[]): number {
  return responses
    .flatMap((r) => r.content)
    .filter((b) => b.type === 'server_tool_use' && b.name === 'web_search').length;
}

/** Prefer what the answer actually cites; fall back to what was retrieved. */
function collectSources(responses: BetaMessage[]): WebSource[] {
  const cited = new Map<string, WebSource>();
  const retrieved = new Map<string, WebSource>();
  for (const block of responses.flatMap((r) => r.content)) {
    if (block.type === 'text') {
      for (const c of block.citations ?? []) {
        if (c.type === 'web_search_result_location') cited.set(c.url, { title: c.title ?? c.url, url: c.url });
      }
    } else if (block.type === 'web_search_tool_result' && Array.isArray(block.content)) {
      for (const r of block.content) retrieved.set(r.url, { title: r.title, url: r.url });
    }
  }
  return [...(cited.size ? cited : retrieved).values()].slice(0, 15);
}
