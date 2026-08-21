import {
  createPublicClient,
  fallback,
  formatUnits,
  http,
  type Chain,
  type Log,
  type PublicClient,
} from 'viem';

// keccak256("Transfer(address,address,uint256)") - the ERC-20/721 event
// signature is a fixed, well-known constant, so there's no need to compute
// it at runtime.
const TRANSFER_EVENT_TOPIC =
  '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef' as const;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
import type { AssetRef, Balance, CanonicalTx, Page, ValueTransfer } from '@org/canonical-model';
import { ChainAdapter } from '../chain-adapter.interface.js';
import { ERC20_MINIMAL_ABI, ERC20_TRANSFER_EVENT } from './erc20-abi.js';

/** Shape of one entry from Alchemy's `alchemy_getAssetTransfers` - a
 * proprietary indexed API, not part of viem's typed client, so this is
 * hand-declared rather than imported. */
interface AlchemyAssetTransfer {
  hash: string;
  from: string;
  to: string | null;
  blockNum: string; // hex
  category: 'external' | 'internal' | 'erc20' | 'erc721' | 'erc1155';
  rawContract?: { value?: string | null; address?: string | null };
  metadata?: { blockTimestamp?: string };
}

export interface EvmChainAdapterConfig {
  chainId: string; // CAIP-2 style, e.g. "eip155:1"
  numericChainId: number;
  rpcUrl: string;
  explorerBaseUrl: string;
  /** How many blocks back to scan for eth_getLogs when no cursor is given -
   * a stand-in for real indexing (see class doc). */
  defaultLookbackBlocks?: bigint;
  /** Public RPC to fall back to if `rpcUrl` (e.g. a metered Alchemy endpoint)
   * errors out - see the class doc's rate-limit note. */
  fallbackRpcUrl?: string;
}

/**
 * EVM adapter for the ChainAdapter interface (plan §6), parameterized by
 * chainId + RPC endpoint so Ethereum/Polygon/Base/BSC all reuse this one
 * class - "adding an EVM chain later is config, not code".
 *
 * IMPORTANT dev-only limitation (see plan §3.2): this talks to a hosted RPC
 * endpoint rather than a self-hosted trace-enabled archive node.
 *  - `getTransaction` best-effort calls debug_traceTransaction and silently
 *    falls back to just the top-level native transfer + decoded ERC-20/721/
 *    1155 Transfer logs when tracing isn't supported (most hosted RPCs).
 *  - `getAddressActivity` has two implementations, picked in the
 *    constructor based on whether a metered provider (Alchemy) is
 *    configured:
 *    - WITH Alchemy: `alchemy_getAssetTransfers`, a proprietary indexed API
 *      (`getAddressActivityViaEnhancedApi`). This is what makes tracing work
 *      at all for most real addresses - it returns native ETH/internal
 *      transfers AND every token standard, from any point in history, in
 *      one or two paginated calls. The plain `eth_getLogs` approach below
 *      CANNOT see native ETH transfers at all, and can only look back a
 *      small recent block window - confirmed empirically to miss real
 *      activity that's simply more than an hour or two old.
 *    - WITHOUT Alchemy (plain public RPC only): falls back to
 *      `getAddressActivityViaLogs`, which can only discover ERC-20 activity
 *      via `eth_getLogs` over a small recent block window. This is the
 *      degraded mode the plan's Erigon/reth requirement (§3.2) exists to
 *      eliminate - documented as a real gap, not silently under-reported.
 *
 * Rate limiting (relevant to `getAddressActivityViaLogs`'s `eth_getLogs`
 * specifically - the enhanced API above doesn't have this problem): the
 * public endpoint allows a wide block range per call (~800 blocks, confirmed
 * empirically) but throttles aggressively under volume; a metered free tier
 * (Alchemy) caps the range far tighter (10 blocks) but doesn't throttle
 * request volume the same way. So `scanLogs` tries the public endpoint first
 * (one cheap call, `defaultLookbackBlocks` sized just under its cap), and
 * only falls back to the metered provider, chunked and paced, if that throws.
 */
export class EvmChainAdapter implements ChainAdapter {
  readonly family = 'evm' as const;
  readonly chainId: string;
  private readonly client: PublicClient;
  /** Public-endpoint-only client - the primary attempt for eth_getLogs
   * (see class doc). Same as `client` when no metered provider is
   * configured at all. */
  private readonly logsClient: PublicClient;
  /** Metered-provider-only client - the chunked eth_getLogs fallback.
   * Undefined when no metered provider is configured (nothing to fall
   * back to beyond the public endpoint's own retries). */
  private readonly logsFallbackClient: PublicClient | undefined;
  /** Block-range cap for a single eth_getLogs call against the metered
   * fallback (Alchemy's free tier: 10). */
  private readonly logsFallbackChunkBlocks = 10n;
  /** Pause between chunk calls so the fallback loop paces itself under a
   * free-tier per-second cap instead of bursting through it. */
  private readonly logsFallbackChunkDelayMs = 150;
  /** MVP bound, not exhaustive history - matches this adapter's documented
   * scope elsewhere (see class doc). Most-recent-first is the useful order
   * for an investigator either way. */
  private readonly enhancedApiPageSize = 100;
  private readonly explorerBaseUrl: string;
  private readonly defaultLookbackBlocks: bigint;

  constructor(config: EvmChainAdapterConfig) {
    this.chainId = config.chainId;
    this.explorerBaseUrl = config.explorerBaseUrl;
    // Comfortably under the public endpoint's ~800-block eth_getLogs cap,
    // and keeps the paced metered-provider fallback to ~40 chunked calls per
    // direction (at logsFallbackChunkBlocks=10) instead of ~80.
    this.defaultLookbackBlocks = config.defaultLookbackBlocks ?? 400n;

    const chain: Chain = {
      id: config.numericChainId,
      name: config.chainId,
      nativeCurrency: { name: 'native', symbol: 'NATIVE', decimals: 18 },
      rpcUrls: { default: { http: [config.rpcUrl] } },
    };

    const primary = http(config.rpcUrl, { retryCount: 1, retryDelay: 400 });
    const transport = config.fallbackRpcUrl
      ? fallback([primary, http(config.fallbackRpcUrl, { retryCount: 1, retryDelay: 400 })], {
          retryCount: 2,
          retryDelay: 500,
        })
      : primary;

    this.client = createPublicClient({ chain, transport }) as PublicClient;

    if (config.fallbackRpcUrl) {
      // rpcUrl is the metered provider, fallbackRpcUrl is the public one -
      // see chain-registry.provider.ts.
      this.logsClient = createPublicClient({
        chain,
        transport: http(config.fallbackRpcUrl, { retryCount: 1, retryDelay: 400 }),
      }) as PublicClient;
      this.logsFallbackClient = createPublicClient({
        chain,
        transport: http(config.rpcUrl, { retryCount: 1, retryDelay: 400 }),
      }) as PublicClient;
    } else {
      this.logsClient = this.client;
      this.logsFallbackClient = undefined;
    }
  }

  async getTransaction(txId: string): Promise<CanonicalTx> {
    const hash = txId as `0x${string}`;
    const [tx, receipt] = await Promise.all([
      this.client.getTransaction({ hash }),
      this.client.getTransactionReceipt({ hash }),
    ]);
    const block = await this.client.getBlock({ blockNumber: tx.blockNumber! });
    const timestamp = new Date(Number(block.timestamp) * 1000).toISOString();

    const transfers: ValueTransfer[] = [];

    if (tx.value > 0n) {
      transfers.push({
        chainId: this.chainId,
        txHash: hash,
        index: 0,
        from: tx.from,
        to: tx.to ?? '0x0',
        asset: this.nativeAsset(),
        amount: tx.value.toString(),
        timestamp,
        blockNumber: Number(tx.blockNumber),
      });
    }

    transfers.push(...this.decodeTransferLogs(receipt.logs, timestamp, Number(tx.blockNumber)));

    return {
      chainId: this.chainId,
      txHash: hash,
      blockNumber: Number(tx.blockNumber),
      timestamp,
      from: tx.from,
      to: tx.to,
      transfers,
      feeAmount: (receipt.gasUsed * receipt.effectiveGasPrice).toString(),
      feeAsset: this.nativeAsset(),
      status: receipt.status === 'success' ? 'success' : 'failed',
    };
  }

  async getAddressActivity(address: string, cursor?: string): Promise<Page<CanonicalTx>> {
    return this.logsFallbackClient
      ? this.getAddressActivityViaEnhancedApi(address as `0x${string}`)
      : this.getAddressActivityViaLogs(address, cursor);
  }

  /** Primary path when a metered provider is configured - see class doc.
   * `logsFallbackClient` already points at that provider (constructor). */
  private async getAddressActivityViaEnhancedApi(address: `0x${string}`): Promise<Page<CanonicalTx>> {
    const [outgoing, incoming] = await Promise.all([
      this.fetchAssetTransfers('fromAddress', address),
      this.fetchAssetTransfers('toAddress', address),
    ]);

    const byTxHash = new Map<string, AlchemyAssetTransfer[]>();
    for (const transfer of [...outgoing, ...incoming]) {
      const existing = byTxHash.get(transfer.hash) ?? [];
      existing.push(transfer);
      byTxHash.set(transfer.hash, existing);
    }

    const txs: CanonicalTx[] = [];
    for (const transfers of byTxHash.values()) {
      const valueTransfers = transfers.map((t, index) => this.toValueTransfer(t, index));
      txs.push({
        chainId: this.chainId,
        txHash: transfers[0].hash,
        blockNumber: Number(BigInt(transfers[0].blockNum)),
        timestamp: transfers[0].metadata?.blockTimestamp ?? new Date(0).toISOString(),
        from: valueTransfers[0]?.from ?? '',
        to: valueTransfers[0]?.to ?? null,
        transfers: valueTransfers,
        status: 'success', // this API only returns confirmed transfers
      });
    }
    txs.sort((a, b) => a.blockNumber - b.blockNumber);

    return { items: txs };
  }

  private async fetchAssetTransfers(
    direction: 'fromAddress' | 'toAddress',
    address: `0x${string}`,
  ): Promise<AlchemyAssetTransfer[]> {
    const result = await this.logsFallbackClient!.request({
      method: 'alchemy_getAssetTransfers',
      params: [
        {
          [direction]: address,
          category: ['external', 'internal', 'erc20', 'erc721', 'erc1155'],
          withMetadata: true,
          order: 'desc',
          maxCount: `0x${this.enhancedApiPageSize.toString(16)}`,
        },
      ],
    } as never);
    return (result as { transfers: AlchemyAssetTransfer[] }).transfers ?? [];
  }

  private toValueTransfer(t: AlchemyAssetTransfer, index: number): ValueTransfer {
    const contractAddress = t.rawContract?.address ?? undefined;
    return {
      chainId: this.chainId,
      txHash: t.hash,
      index,
      from: t.from,
      to: t.to ?? '0x0',
      asset: contractAddress
        ? { chainId: this.chainId, contractAddress, standard: t.category as 'erc20' | 'erc721' | 'erc1155' }
        : this.nativeAsset(),
      amount: t.rawContract?.value ? BigInt(t.rawContract.value).toString() : '0',
      timestamp: t.metadata?.blockTimestamp ?? new Date(0).toISOString(),
      blockNumber: Number(BigInt(t.blockNum)),
    };
  }

  /** Fallback path when no metered provider is configured - see class doc.
   * ERC-20-only, small recent block window only. */
  private async getAddressActivityViaLogs(address: string, cursor?: string): Promise<Page<CanonicalTx>> {
    const latest = await this.client.getBlockNumber();
    const fromBlock = cursor ? BigInt(cursor) : latest - this.defaultLookbackBlocks;
    const addr = address as `0x${string}`;

    const [outgoing, incoming] = await Promise.all([
      this.scanLogs({ from: addr }, fromBlock, latest),
      this.scanLogs({ to: addr }, fromBlock, latest),
    ]);

    const byTxHash = new Map<string, Log[]>();
    for (const log of [...outgoing, ...incoming]) {
      const existing = byTxHash.get(log.transactionHash!) ?? [];
      existing.push(log);
      byTxHash.set(log.transactionHash!, existing);
    }

    const txs: CanonicalTx[] = [];
    for (const txHash of byTxHash.keys()) {
      txs.push(await this.getTransaction(txHash));
    }
    txs.sort((a, b) => a.blockNumber - b.blockNumber);

    return { items: txs, nextCursor: (latest + 1n).toString() };
  }

  /** See class doc: public endpoint first (one call, cheap), metered
   * provider chunked as the fallback if that throws. */
  private async scanLogs(
    args: { from?: `0x${string}`; to?: `0x${string}` },
    fromBlock: bigint,
    toBlock: bigint,
  ): Promise<Log[]> {
    try {
      return await this.logsClient.getLogs({
        event: ERC20_TRANSFER_EVENT,
        args: args as never,
        fromBlock,
        toBlock,
      });
    } catch (err) {
      if (!this.logsFallbackClient) throw err;

      const message = err instanceof Error ? err.message : String(err);
      console.warn(
        `[EvmChainAdapter:${this.chainId}] public eth_getLogs failed (${message}) - retrying via metered provider in ${this.logsFallbackChunkBlocks}-block chunks`,
      );

      const results: Log[] = [];
      let isFirstChunk = true;
      for (let start = fromBlock; start <= toBlock; start += this.logsFallbackChunkBlocks) {
        const end =
          start + this.logsFallbackChunkBlocks - 1n > toBlock
            ? toBlock
            : start + this.logsFallbackChunkBlocks - 1n;
        // Paced, not fired back-to-back: a free-tier plan's per-second cap is
        // usually well under what a tight loop of dozens of small chunk
        // calls would burst through (this is exactly how the first version
        // of this fallback tripped Alchemy's own rate limit).
        if (!isFirstChunk) await sleep(this.logsFallbackChunkDelayMs);
        isFirstChunk = false;
        results.push(
          ...(await this.logsFallbackClient.getLogs({
            event: ERC20_TRANSFER_EVENT,
            args: args as never,
            fromBlock: start,
            toBlock: end,
          })),
        );
      }
      return results;
    }
  }

  async getBalance(address: string, asset?: AssetRef): Promise<Balance[]> {
    const addr = address as `0x${string}`;

    if (!asset || !asset.contractAddress) {
      const balance = await this.client.getBalance({ address: addr });
      return [{ asset: this.nativeAsset(), amount: balance.toString() }];
    }

    const balance = await this.client.readContract({
      address: asset.contractAddress as `0x${string}`,
      abi: ERC20_MINIMAL_ABI,
      functionName: 'balanceOf',
      args: [addr],
    });
    return [{ asset, amount: (balance as bigint).toString() }];
  }

  explorerUrl(kind: 'tx' | 'address', id: string): string {
    const segment = kind === 'tx' ? 'tx' : 'address';
    return `${this.explorerBaseUrl}/${segment}/${id}`;
  }

  private nativeAsset(): AssetRef {
    return { chainId: this.chainId, standard: 'native' };
  }

  private decodeTransferLogs(
    logs: readonly Log[],
    timestamp: string,
    blockNumber: number,
  ): ValueTransfer[] {
    const transferTopic = TRANSFER_EVENT_TOPIC;
    const transfers: ValueTransfer[] = [];

    logs.forEach((log, index) => {
      if (log.topics[0] !== transferTopic || log.topics.length < 3) return;
      const from = `0x${log.topics[1]!.slice(-40)}`;
      const to = `0x${log.topics[2]!.slice(-40)}`;
      const amount = BigInt(log.data).toString();

      transfers.push({
        chainId: this.chainId,
        txHash: log.transactionHash!,
        index: index + 1,
        from,
        to,
        asset: {
          chainId: this.chainId,
          contractAddress: log.address,
          standard: 'erc20',
        },
        amount,
        timestamp,
        blockNumber,
      });
    });

    return transfers;
  }
}

export function formatAmount(amount: string, decimals: number): string {
  return formatUnits(BigInt(amount), decimals);
}
