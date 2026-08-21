// Canonical vocabulary shared by every service - normalizes account-model
// (EVM/Solana) and UTXO-model (Bitcoin) chains into one graph shape.
// See blockchain-forensics-platform-plan.md §6.

export type ChainFamily = 'evm' | 'utxo' | 'account';

export interface AssetRef {
  chainId: string;
  /** Native asset if undefined; otherwise contract/mint address. */
  contractAddress?: string;
  symbol?: string;
  decimals?: number;
  standard?: 'native' | 'erc20' | 'erc721' | 'erc1155' | 'spl';
}

export interface Balance {
  asset: AssetRef;
  amount: string; // base units, string to avoid float precision loss
}

/** A single value movement, already decomposed from the raw tx (internal txs,
 * UTXO in/out, or SPL transfers all normalize to this). */
export interface ValueTransfer {
  chainId: string;
  txHash: string;
  /** Position within the tx - trace index (EVM), vout index (UTXO), instruction index (SPL). */
  index: number;
  from: string;
  to: string;
  asset: AssetRef;
  amount: string;
  timestamp: string; // ISO 8601
  blockNumber: number;
}

export interface CanonicalTx {
  chainId: string;
  txHash: string;
  blockNumber: number;
  timestamp: string;
  from: string;
  to: string | null;
  transfers: ValueTransfer[];
  /** Raw fee/gas, kept for evidentiary completeness, not used in graph logic. */
  feeAmount?: string;
  feeAsset?: AssetRef;
  status: 'success' | 'failed';
}

export interface Page<T> {
  items: T[];
  nextCursor?: string;
}

export type NodeKind = 'Address' | 'Entity' | 'Token';

export interface AddressNode {
  kind: 'Address';
  id: string; // `${chainId}:${address}`
  chainId: string;
  address: string;
  /** Set by Watchtower's `entity.flagged` taint propagation (plan §9), not by tracing itself. */
  flagged?: boolean;
  typology?: string;
  confidence?: number;
}

export interface EntityNode {
  kind: 'Entity';
  id: string; // cluster id
  label?: string;
  clusterMethod?: 'co-spend' | 'manual' | 'heuristic';
  confidence?: number;
}

export interface TokenNode {
  kind: 'Token';
  id: string; // `${chainId}:${contractAddress}`
  asset: AssetRef;
}

export type GraphNode = AddressNode | EntityNode | TokenNode;

export type EdgeKind = 'VALUE_TRANSFER' | 'PART_OF_CLUSTER' | 'INTERACTED_WITH';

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
  fromId: string; // Address node id
  toId: string; // Entity node id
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
