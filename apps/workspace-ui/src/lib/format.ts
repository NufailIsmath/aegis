import type { AssetRef, GraphEdge } from './types';

export function shortAddress(address: string): string {
  return address.length > 14 ? `${address.slice(0, 8)}…${address.slice(-6)}` : address;
}

/**
 * Amounts arrive as raw base units; token decimals are only known when the
 * adapter could resolve them, so fall back to showing the raw integer rather
 * than silently implying a wrong scale.
 *
 * Everything here is optional-chained on purpose: the graph is an append-only
 * store that still holds edges written by earlier builds carrying nothing but
 * their merge key, and a missing `asset` must not take the whole canvas down.
 */
export function formatAmount(edge: GraphEdge): string {
  if (edge.kind !== 'VALUE_TRANSFER') return '';
  if (edge.amount == null) return '—';
  const asset: Partial<AssetRef> = edge.asset ?? {};
  const symbol =
    asset.symbol ?? (asset.contractAddress ? shortAddress(asset.contractAddress) : '');
  const decimals = asset.decimals;
  if (decimals == null) return `${edge.amount} ${symbol}`.trim();
  try {
    const raw = BigInt(edge.amount);
    const base = 10n ** BigInt(decimals);
    const whole = (raw / base).toLocaleString('en-US');
    const fraction = (raw % base).toString().padStart(decimals, '0').slice(0, 5).replace(/0+$/, '');
    return `${whole}${fraction ? `.${fraction}` : ''} ${symbol}`.trim();
  } catch {
    return `${edge.amount} ${symbol}`.trim();
  }
}

export function formatTimestamp(value: string | undefined): string {
  const parsed = value ? Date.parse(value) : NaN;
  if (!Number.isFinite(parsed) || parsed <= 0) return '—';
  return new Date(parsed).toLocaleString();
}
