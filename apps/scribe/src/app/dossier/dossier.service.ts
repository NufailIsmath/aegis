import { Injectable } from '@nestjs/common';
import type { GraphEdge, GraphNode, ValueTransferEdge } from '@org/canonical-model';
import { CaseDetail, CaseMgmtClient } from '../case-mgmt-client.service.js';
import { PathfinderClient } from '../pathfinder-client.service.js';

export interface CaseExport {
  caseId: string;
  title: string;
  subjects: Array<{ chainId: string; address: string; label?: string }>;
  nodes: GraphNode[];
  edges: GraphEdge[];
  generatedAt: string;
}

export interface Dossier {
  caseExport: CaseExport;
  executiveSummary: string;
  flowOfFundsNarrative: string;
  entityProfiles: string;
  riskAssessment: string;
  recommendedNextSteps: string;
  groundedByLLM: boolean;
}

/**
 * Implements plan §8 steps 1-2 (deterministic CaseExport + templated
 * skeleton) only. Step 3 - a self-hosted LLM writing prose from the
 * CaseExport with a fact-verification post-check - is Phase 8 and explicitly
 * NOT wired here (`groundedByLLM: false`); every section below is generated
 * by plain string templates over the extracted facts, so nothing is invented.
 */
@Injectable()
export class DossierService {
  constructor(
    private readonly caseMgmtClient: CaseMgmtClient,
    private readonly pathfinderClient: PathfinderClient,
  ) {}

  /** Loads the case and its persisted subgraph into the deterministic
   * CaseExport fact base - shared by the dossier and the AI analyst so both
   * reason over exactly the same facts. */
  async loadCase(
    caseId: string,
    bearerToken: string,
  ): Promise<{ investigationCase: CaseDetail; caseExport: CaseExport }> {
    const investigationCase = await this.caseMgmtClient.getCase(caseId, bearerToken);
    const nodeIds = investigationCase.subjects.map((s) => `${s.chainId}:${s.address}`);
    const subgraph = nodeIds.length
      ? await this.pathfinderClient.querySubgraph(nodeIds, bearerToken)
      : { nodes: [], edges: [] };

    const caseExport: CaseExport = {
      caseId: investigationCase.id,
      title: investigationCase.title,
      subjects: investigationCase.subjects.map((s) => ({
        chainId: s.chainId,
        address: s.address,
        label: s.label,
      })),
      nodes: subgraph.nodes,
      edges: subgraph.edges,
      generatedAt: new Date().toISOString(),
    };

    return { investigationCase, caseExport };
  }

  async generate(caseId: string, bearerToken: string): Promise<Dossier> {
    const { caseExport } = await this.loadCase(caseId, bearerToken);

    return {
      caseExport,
      executiveSummary: this.buildExecutiveSummary(caseExport),
      flowOfFundsNarrative: this.buildFlowOfFundsNarrative(caseExport),
      entityProfiles: this.buildEntityProfiles(caseExport),
      riskAssessment: this.buildRiskAssessment(caseExport),
      recommendedNextSteps:
        'Deterministic skeleton only - self-hosted LLM narrative generation ' +
        '(plan §8 step 3) is not yet wired. Review the extracted facts above ' +
        'and draft next steps manually.',
      groundedByLLM: false,
    };
  }

  private buildExecutiveSummary(caseExport: CaseExport): string {
    const chains = new Set(caseExport.subjects.map((s) => s.chainId));
    return (
      `Case "${caseExport.title}" tracks ${caseExport.subjects.length} subject(s) ` +
      `across ${chains.size} chain(s), with ${caseExport.edges.length} traced value ` +
      `transfer(s) among ${caseExport.nodes.length} node(s).`
    );
  }

  private buildFlowOfFundsNarrative(caseExport: CaseExport): string {
    const transfers = caseExport.edges.filter(
      (e): e is ValueTransferEdge => e.kind === 'VALUE_TRANSFER',
    );
    if (transfers.length === 0) return 'No traced value transfers are in scope for this case.';

    return transfers
      .map(
        (t) =>
          // Optional-chained: the graph still holds edges written by earlier
          // builds that carry only their merge key, and a dossier must not 500
          // because one historical transfer lost its asset reference.
          `${t.amount ?? 'unknown amount'} of ${t.asset?.contractAddress ?? 'native asset'} ` +
          `moved from ${t.fromId} ` +
          `to ${t.toId} in tx ${t.txHash} at ${t.timestamp}.`,
      )
      .join(' ');
  }

  private buildEntityProfiles(caseExport: CaseExport): string {
    const flagged = caseExport.nodes.filter(
      (n): n is GraphNode & { flagged: true; typology?: string; confidence?: number } =>
        n.kind === 'Address' && (n as { flagged?: boolean }).flagged === true,
    );
    if (flagged.length === 0) return 'No subjects are currently flagged by Watchtower.';

    return flagged
      .map(
        (n) =>
          `${(n as { address: string }).address} is flagged as ${n.typology} ` +
          `(confidence ${n.confidence}).`,
      )
      .join(' ');
  }

  private buildRiskAssessment(caseExport: CaseExport): string {
    const flaggedCount = caseExport.nodes.filter(
      (n) => (n as { flagged?: boolean }).flagged === true,
    ).length;
    return flaggedCount === 0
      ? 'No elevated risk indicators found among traced entities.'
      : `${flaggedCount} of ${caseExport.nodes.length} traced entities carry an active Watchtower flag.`;
  }
}
