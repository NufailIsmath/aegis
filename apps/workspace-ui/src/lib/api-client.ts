import { getToken } from './auth-storage';
import type {
  AnalystAnswer,
  AnalystStatus,
  CaseDetail,
  CaseSummary,
  ChatTurn,
  Dossier,
  PatternAssessment,
  Subgraph,
} from './types';

const GATEWAY_URL = process.env['NEXT_PUBLIC_GATEWAY_URL'] ?? 'http://localhost:3000/api';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const response = await fetch(`${GATEWAY_URL}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => ({ message: response.statusText }));
    throw new ApiError(response.status, body.message ?? 'Request failed');
  }

  return response.status === 204 ? (undefined as T) : response.json();
}

// chain-data is internal-only (plan §5), so explorer bases are resolved on the
// frontend rather than via a gateway route. Exported synchronously as well as
// through api.explorerUrl() because the graph canvas renders links for a whole
// list of transfers at once, where awaiting a promise per row is pointless.
const EXPLORER_BASES: Record<string, string> = {
  'eip155:1': 'https://etherscan.io',
  'eip155:137': 'https://polygonscan.com',
  'eip155:8453': 'https://basescan.org',
  'eip155:56': 'https://bscscan.com',
};

export function explorerLink(chainId: string, kind: 'tx' | 'address', id: string): string {
  return `${EXPLORER_BASES[chainId] ?? EXPLORER_BASES['eip155:1']}/${kind}/${id}`;
}

export const api = {
  login: (email: string, password: string) =>
    request<{ accessToken: string }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  bootstrap: (agencyName: string, email: string, password: string) =>
    request<{ accessToken: string }>('/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ agencyName, email, password }),
    }),

  listCases: () => request<CaseSummary[]>('/cases'),

  createCase: (title: string, description?: string) =>
    request<CaseSummary>('/cases', { method: 'POST', body: JSON.stringify({ title, description }) }),

  getCase: (caseId: string) => request<CaseDetail>(`/cases/${caseId}`),

  addSubject: (caseId: string, chainId: string, address: string, label?: string) =>
    request(`/cases/${caseId}/subjects`, {
      method: 'POST',
      body: JSON.stringify({ chainId, address, label }),
    }),

  updateSubject: (
    caseId: string,
    subjectId: string,
    body: { label?: string; notes?: string },
  ) =>
    request(`/cases/${caseId}/subjects/${subjectId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  trace: (chainId: string, seedAddresses: string[], maxHops: number, investigationId: string) =>
    request<Subgraph>('/trace', {
      method: 'POST',
      body: JSON.stringify({ chainId, seedAddresses, maxHops, investigationId }),
    }),

  subgraph: (nodeIds: string[]) =>
    request<Subgraph>(`/subgraph?nodeIds=${encodeURIComponent(nodeIds.join(','))}`),

  explorerUrl: async (chainId: string, kind: 'tx' | 'address', id: string) =>
    explorerLink(chainId, kind, id),

  flagEntity: (
    addresses: string[],
    chainIds: string[],
    typology: string,
    confidence: number,
  ) =>
    request('/flags', {
      method: 'POST',
      body: JSON.stringify({ addresses, chainIds, typology, confidence }),
    }),

  generateDossier: (caseId: string) =>
    request<Dossier>(`/dossier/${caseId}/generate`, { method: 'POST' }),

  analystStatus: () => request<AnalystStatus>('/analyst/status'),

  askAnalyst: (caseId: string, messages: ChatTurn[], webResearch: boolean) =>
    request<AnalystAnswer>(`/analyst/${caseId}/ask`, {
      method: 'POST',
      body: JSON.stringify({ messages, webResearch }),
    }),

  assessPatterns: (caseId: string, webResearch: boolean) =>
    request<PatternAssessment>(`/analyst/${caseId}/patterns`, {
      method: 'POST',
      body: JSON.stringify({ webResearch }),
    }),
};
