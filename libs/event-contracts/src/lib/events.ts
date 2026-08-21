import { z } from 'zod';

// Event contracts referenced throughout the plan (§5, §9) - the payload shapes
// are the integration contract between services, so they live in one shared
// place rather than being duplicated per-service.

export const EntityFlaggedSchema = z.object({
  entityId: z.string(),
  addresses: z.array(z.string()),
  chainIds: z.array(z.string()),
  typology: z.enum([
    'rug-pull',
    'phishing-drainer',
    'ponzi',
    'pig-butchering',
    'ransomware',
    'sanctions-evasion',
    'mixer-laundering',
    'other',
  ]),
  confidence: z.number().min(0).max(1),
  source: z.string(),
  evidenceRefs: z.array(z.string()).default([]),
  flaggedAt: z.string(),
});
export type EntityFlagged = z.infer<typeof EntityFlaggedSchema>;

export const BlockIndexedSchema = z.object({
  chainId: z.string(),
  blockNumber: z.number(),
  txCount: z.number(),
  indexedAt: z.string(),
});
export type BlockIndexed = z.infer<typeof BlockIndexedSchema>;

export const GraphUpdatedSchema = z.object({
  caseId: z.string().optional(),
  investigationId: z.string(),
  addedNodeIds: z.array(z.string()).default([]),
  addedEdgeIds: z.array(z.string()).default([]),
  reason: z.enum(['trace-expansion', 'taint-propagation', 'manual-edit']),
  updatedAt: z.string(),
});
export type GraphUpdated = z.infer<typeof GraphUpdatedSchema>;

export const EVENT_SUBJECTS = {
  entityFlagged: 'aegis.entity.flagged',
  blockIndexed: 'aegis.block.indexed',
  graphUpdated: 'aegis.graph.updated',
} as const;

export type EventSubject = (typeof EVENT_SUBJECTS)[keyof typeof EVENT_SUBJECTS];

export const EVENT_SCHEMAS = {
  [EVENT_SUBJECTS.entityFlagged]: EntityFlaggedSchema,
  [EVENT_SUBJECTS.blockIndexed]: BlockIndexedSchema,
  [EVENT_SUBJECTS.graphUpdated]: GraphUpdatedSchema,
} as const;

export interface EventPayloadMap {
  [EVENT_SUBJECTS.entityFlagged]: EntityFlagged;
  [EVENT_SUBJECTS.blockIndexed]: BlockIndexed;
  [EVENT_SUBJECTS.graphUpdated]: GraphUpdated;
}
