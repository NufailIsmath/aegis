import { createHash } from 'node:crypto';

export const GENESIS_HASH = '0'.repeat(64);

export interface AuditEntryInput {
  previousHash: string;
  action: string;
  userId?: string;
  resourceType?: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  createdAt: string; // ISO 8601
}

/** Deterministic hash committing an audit row to the one before it - the
 * hash chain that makes the log tamper-evident (plan §7). */
export function computeEntryHash(entry: AuditEntryInput): string {
  const canonical = JSON.stringify({
    previousHash: entry.previousHash,
    action: entry.action,
    userId: entry.userId ?? null,
    resourceType: entry.resourceType ?? null,
    resourceId: entry.resourceId ?? null,
    metadata: entry.metadata ?? null,
    createdAt: entry.createdAt,
  });
  return createHash('sha256').update(canonical).digest('hex');
}

export function verifyChain(
  entries: Array<AuditEntryInput & { entryHash: string }>,
): { valid: boolean; brokenAtIndex?: number } {
  let expectedPrevious = GENESIS_HASH;
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    if (entry.previousHash !== expectedPrevious) return { valid: false, brokenAtIndex: i };
    if (computeEntryHash(entry) !== entry.entryHash) return { valid: false, brokenAtIndex: i };
    expectedPrevious = entry.entryHash;
  }
  return { valid: true };
}
