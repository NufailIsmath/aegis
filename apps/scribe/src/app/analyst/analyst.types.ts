import { z } from 'zod';
import { TYPOLOGY_IDS } from './typologies.js';

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface WebSource {
  title: string;
  url: string;
}

export interface AnalystAnswer {
  answer: string;
  sources: WebSource[];
  webSearchCount: number;
  model: string;
  /** The model (and its fallback) declined; `answer` then explains why. */
  refused: boolean;
}

export const VERDICTS = ['strong', 'moderate', 'weak', 'not_observed', 'insufficient_data'] as const;

export const PatternReportSchema = z.object({
  overallSummary: z.string(),
  matches: z.array(
    z.object({
      typologyId: z.string(),
      name: z.string(),
      verdict: z.enum(VERDICTS),
      confidence: z.number(),
      evidence: z.array(z.string()),
      missingData: z.array(z.string()),
      references: z.array(z.object({ title: z.string(), url: z.string() })),
    }),
  ),
  dataGaps: z.array(z.string()),
  recommendedNextSteps: z.array(z.string()),
});

export type PatternReport = z.infer<typeof PatternReportSchema>;

export interface PatternAssessment extends PatternReport {
  sources: WebSource[];
  webSearchCount: number;
  model: string;
}

/** JSON Schema twin of PatternReportSchema for the report tool - strict tool
 * schemas need every property required and additionalProperties: false. */
export const PATTERN_REPORT_JSON_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['overallSummary', 'matches', 'dataGaps', 'recommendedNextSteps'],
  properties: {
    overallSummary: {
      type: 'string',
      description: 'Two to four sentences: which patterns the case most resembles and how solid that is.',
    },
    matches: {
      type: 'array',
      description: 'One entry per library typology (every id), plus any additional pattern found in research (typologyId "other").',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['typologyId', 'name', 'verdict', 'confidence', 'evidence', 'missingData', 'references'],
        properties: {
          typologyId: { type: 'string', enum: [...TYPOLOGY_IDS, 'other'] },
          name: { type: 'string' },
          verdict: { type: 'string', enum: [...VERDICTS] },
          confidence: { type: 'number', description: '0 to 1: confidence in the verdict itself.' },
          evidence: {
            type: 'array',
            items: { type: 'string' },
            description: 'Concrete facts from the case data (addresses, tx hashes, amounts, timings) supporting the verdict.',
          },
          missingData: {
            type: 'array',
            items: { type: 'string' },
            description: 'What would be needed to confirm or rule out this pattern.',
          },
          references: {
            type: 'array',
            description: 'Web sources consulted for this pattern, if any. Only URLs actually returned by web search.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['title', 'url'],
              properties: { title: { type: 'string' }, url: { type: 'string' } },
            },
          },
        },
      },
    },
    dataGaps: { type: 'array', items: { type: 'string' } },
    recommendedNextSteps: { type: 'array', items: { type: 'string' } },
  },
} as const;

export interface LlmRequest {
  instructions: string;
  caseContext: string;
  webResearch: boolean;
}

/**
 * The seam that keeps the analyst provider-pluggable: the Anthropic provider
 * is wired today; a self-hosted provider (plan §8 step 3, for the closed
 * no-egress deployment) implements the same two calls.
 */
export interface LlmProvider {
  readonly id: string;
  readonly model: string;
  /** True when case data leaves the deployment perimeter - surfaced in the UI. */
  readonly externalEgress: boolean;
  readonly supportsWebResearch: boolean;
  ask(request: LlmRequest & { history: ChatTurn[] }): Promise<AnalystAnswer>;
  assessPatterns(request: LlmRequest & { task: string }): Promise<PatternAssessment>;
}

export const LLM_PROVIDER = Symbol('LLM_PROVIDER');
