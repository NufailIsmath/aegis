import type { ValueTransferEdge } from '@org/canonical-model';
import type { CaseDetail } from '../case-mgmt-client.service.js';
import type { CaseExport } from '../dossier/dossier.service.js';
import { buildCaseContext } from './case-context.js';

const SUSPECT = '0xAbCdEf0000000000000000000000000000000001';
const HOP1 = '0x0000000000000000000000000000000000000002';
const HOP2 = '0x0000000000000000000000000000000000000003';

function transfer(from: string, to: string, amount: string, minute: number, decimals?: number): ValueTransferEdge {
  return {
    kind: 'VALUE_TRANSFER',
    fromId: `eip155:1:${from.toLowerCase()}`,
    toId: `eip155:1:${to.toLowerCase()}`,
    asset: { chainId: 'eip155:1', symbol: 'ETH', decimals },
    amount,
    txHash: `0xtx${minute}`,
    timestamp: new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString(),
    chainId: 'eip155:1',
    index: 0,
  };
}

function fixture(edges: ValueTransferEdge[]): { investigationCase: CaseDetail; caseExport: CaseExport } {
  const investigationCase: CaseDetail = {
    id: 'case-1',
    title: 'Test case',
    subjects: [{ id: 's1', chainId: 'eip155:1', address: SUSPECT, label: 'Suspect wallet', notes: 'Victim paid here' }],
  };
  const ids = new Set(edges.flatMap((e) => [e.fromId, e.toId]));
  const caseExport: CaseExport = {
    caseId: 'case-1',
    title: 'Test case',
    subjects: [{ chainId: 'eip155:1', address: SUSPECT, label: 'Suspect wallet' }],
    nodes: [...ids].map((id) => ({
      kind: 'Address' as const,
      id,
      chainId: 'eip155:1',
      address: id.split(':')[2],
      ...(id.endsWith('3') ? { flagged: true, typology: 'mixer', confidence: 0.9 } : {}),
    })),
    edges,
    generatedAt: '2026-01-02T00:00:00.000Z',
  };
  return { investigationCase, caseExport };
}

describe('buildCaseContext', () => {
  it('matches a checksummed subject to its lowercase node, labels it, and measures hops and dwell', () => {
    const { investigationCase, caseExport } = fixture([
      transfer(SUSPECT, HOP1, '1500000000000000000', 0, 18),
      transfer(HOP1, HOP2, '1400000000000000000', 30, 18),
    ]);
    const { text, stats } = buildCaseContext(investigationCase, caseExport);

    expect(stats).toEqual({ subjects: 1, addresses: 3, transfers: 2, flagged: 1 });
    expect(text).toContain(`${SUSPECT.toLowerCase()} ("Suspect wallet") -> ${HOP1}`);
    expect(text).toContain('| 1.5 ETH | 0xtx0');
    expect(text).toMatch(new RegExp(`${HOP1} \\| hop 1 .*dwell 30m`));
    expect(text).toMatch(new RegExp(`${HOP2} \\| hop 2 \\| FLAGGED`));
    expect(text).toContain('notes: """Victim paid here"""');
  });

  it('reports raw amounts and declares the missing decimals as a data gap instead of guessing', () => {
    const { investigationCase, caseExport } = fixture([transfer(SUSPECT, HOP1, '42', 0)]);
    const { text, dataGaps } = buildCaseContext(investigationCase, caseExport);

    expect(text).toContain('42 raw base units of ETH');
    expect(dataGaps.some((g) => g.includes('no token decimals'))).toBe(true);
    expect(dataGaps.some((g) => g.includes('single chain'))).toBe(true);
  });
});
