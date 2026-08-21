// Lightweight local mirror of the backend's shapes - the frontend
// deliberately doesn't import @org/canonical-model etc. directly to keep
// the Next.js bundle decoupled from the NestJS-oriented workspace libs.

export interface AuthenticatedUser {
  userId: string;
  agencyId: string;
  email: string;
  roles: string[];
  permissions: string[];
}

export interface CaseSummary {
  id: string;
  title: string;
  description?: string;
  status: 'open' | 'closed' | 'archived';
  agencyId: string;
  createdBy: string;
  createdAt: string;
}

export interface CaseSubject {
  id: string;
  chainId: string;
  address: string;
  label?: string;
  notes?: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

export interface CaseDetail extends CaseSummary {
  subjects: CaseSubject[];
  documents: CaseDocument[];
}

export interface CaseDocument {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
}

export type AssetRef = {
  chainId: string;
  contractAddress?: string;
  symbol?: string;
  decimals?: number;
  standard?: 'native' | 'erc20' | 'erc721' | 'erc1155' | 'spl';
};

export interface AddressNode {
  kind: 'Address';
  id: string;
  chainId: string;
  address: string;
  flagged?: boolean;
  typology?: string;
  confidence?: number;
}

export interface EntityNode {
  kind: 'Entity';
  id: string;
  label?: string;
  clusterMethod?: string;
  confidence?: number;
}

export interface TokenNode {
  kind: 'Token';
  id: string;
  asset: AssetRef;
}

export type GraphNode = AddressNode | EntityNode | TokenNode;

export interface ValueTransferEdge {
  kind: 'VALUE_TRANSFER';
  fromId: string;
  toId: string;
  asset: AssetRef;
  amount: string;
  txHash: string;
  timestamp: string;
  chainId: string;
  index: number;
}

export interface PartOfClusterEdge {
  kind: 'PART_OF_CLUSTER';
  fromId: string;
  toId: string;
  confidence: number;
}

export interface InteractedWithEdge {
  kind: 'INTERACTED_WITH';
  fromId: string;
  toId: string;
  firstSeen: string;
  lastSeen: string;
  txCount: number;
}

export type GraphEdge = ValueTransferEdge | PartOfClusterEdge | InteractedWithEdge;

export interface Subgraph {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export interface GraphUpdatedEvent {
  caseId?: string;
  investigationId: string;
  addedNodeIds: string[];
  addedEdgeIds: string[];
  reason: 'trace-expansion' | 'taint-propagation' | 'manual-edit';
  updatedAt: string;
}

export interface EntityFlaggedEvent {
  entityId: string;
  addresses: string[];
  chainIds: string[];
  typology: string;
  confidence: number;
  source: string;
  evidenceRefs: string[];
  flaggedAt: string;
}
