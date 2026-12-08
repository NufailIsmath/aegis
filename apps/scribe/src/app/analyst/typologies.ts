/**
 * Curated library of known crypto attack and laundering typologies. It is
 * always sent to the analyst model so pattern matching has a fixed,
 * auditable baseline that works offline; live web research (when the
 * provider supports it) only supplements it with recent incidents.
 *
 * Indicators are phrased in terms of what the case graph can actually show
 * (transfer shape, timing, counterparties) versus what needs off-chain data,
 * so the model can say precisely which half of a pattern is evidenced.
 */
export interface Typology {
  id: string;
  name: string;
  category: 'laundering' | 'theft' | 'fraud' | 'evasion';
  summary: string;
  onChainIndicators: string[];
  confirmingData: string[];
  examples: string[];
}

export const TYPOLOGIES: Typology[] = [
  {
    id: 'peel-chain',
    name: 'Peel chain',
    category: 'laundering',
    summary:
      'A large balance is moved through a long sequence of fresh addresses; at each hop a small amount is "peeled" off to a cash-out or service address and the remainder continues to the next hop.',
    onChainIndicators: [
      'Linear chain of addresses each with ~1 inbound and ~2 outbound transfers',
      'One outbound leg is much larger than the other and feeds the next hop',
      'Short dwell time per hop (minutes to hours), often automated cadence',
      'Intermediate addresses are single-use (no other history)',
      'Small peeled amounts land at exchange deposit or service addresses',
    ],
    confirmingData: [
      'Deeper trace along the large leg (peel chains often run 10+ hops)',
      'Attribution of the peel destinations (exchange deposit addresses)',
    ],
    examples: ['Common in BTC ransomware and hack proceeds; also seen on EVM chains after large thefts'],
  },
  {
    id: 'mixer',
    name: 'Mixer / tumbler / privacy pool',
    category: 'laundering',
    summary:
      'Funds are deposited into a pooling service (e.g. Tornado Cash, Railgun, CoinJoin implementations, custodial mixers) to break the on-chain link between source and destination.',
    onChainIndicators: [
      'Transfers to known mixer contracts or pools',
      'Deposits in fixed denominations (e.g. 0.1 / 1 / 10 / 100 ETH)',
      'Withdrawals to fresh addresses after a delay, often in the same denominations',
      'Fresh withdrawal addresses funded for gas via relayers',
    ],
    confirmingData: [
      'Attribution of contract addresses to a mixer',
      'Timing/amount correlation between deposits and candidate withdrawals',
      'Sanctions status of the mixer (OFAC designations)',
    ],
    examples: ['Tornado Cash use after the Ronin and Harmony bridge hacks (2022)'],
  },
  {
    id: 'chain-hopping',
    name: 'Cross-chain bridge hopping',
    category: 'laundering',
    summary:
      'Proceeds are moved across blockchains through bridges or cross-chain swap services, often repeatedly, to fragment the trail across ecosystems.',
    onChainIndicators: [
      'Transfers into bridge contracts or cross-chain routers',
      'Rapid movement after receipt of stolen or illicit funds',
      'Asset changes into wrapped or bridged tokens',
    ],
    confirmingData: [
      'Destination-chain transactions (the graph may cover only one chain)',
      'Bridge event logs linking source deposit to destination release',
    ],
    examples: ['Lazarus Group laundering routes through bridges and THORChain'],
  },
  {
    id: 'structuring-fan-out',
    name: 'Structuring / fan-out (smurfing)',
    category: 'laundering',
    summary:
      'A large amount is split across many addresses in smaller amounts to stay under reporting or monitoring thresholds, or to parallelise cash-out.',
    onChainIndicators: [
      'One address sending to many fresh addresses in a short window',
      'Similar or round amounts per leg',
      'Downstream addresses behave alike (same timing, same destinations)',
    ],
    confirmingData: ['Downstream trace of the fan-out legs', 'Exchange deposit attribution for the legs'],
    examples: ['Common before exchange cash-out and in scam proceeds distribution'],
  },
  {
    id: 'consolidation-fan-in',
    name: 'Consolidation / fan-in',
    category: 'laundering',
    summary:
      'Funds from many sources are gathered into one address, typical of a scam collection wallet, a drainer operator, or a pre-cash-out aggregation step.',
    onChainIndicators: [
      'One address receiving from many unrelated senders',
      'Onward movement of the aggregated balance in few large transfers',
      'Senders look like victims (single payment, otherwise unrelated history)',
    ],
    confirmingData: ['Victim reports matching the sender addresses', 'Attribution of the onward destination'],
    examples: ['Pig-butchering collection wallets; drainer operator wallets'],
  },
  {
    id: 'exchange-cash-out',
    name: 'Exchange cash-out',
    category: 'laundering',
    summary:
      'Illicit funds are deposited to centralised exchange deposit addresses to be converted to fiat, which is also the most common point where identity can be obtained.',
    onChainIndicators: [
      'Transfers to addresses that forward to an exchange hot wallet (deposit address sweep pattern)',
      'Deposit address receives, then sweeps its full balance to a large hot wallet',
    ],
    confirmingData: [
      'Exchange attribution of the deposit or hot wallet',
      'KYC records via legal process to the exchange',
    ],
    examples: ['Final step in most theft and fraud cases'],
  },
  {
    id: 'pig-butchering',
    name: 'Pig-butchering / investment fraud',
    category: 'fraud',
    summary:
      'Victims are groomed (often via social or dating apps) into "investing" on a fake platform; their deposits go to scammer-controlled wallets and are laundered, frequently via USDT on TRON or Ethereum.',
    onChainIndicators: [
      'Victim sends escalating payments to the same destination over days or weeks',
      'Heavy stablecoin (USDT/USDC) usage',
      'Destination consolidates from many victims then fans out to OTC or exchange addresses',
    ],
    confirmingData: ['Victim statements and chat records', 'Fake platform domain and its deposit addresses'],
    examples: ['Industrial-scale operations in Southeast Asia (UNODC and FBI IC3 reporting)'],
  },
  {
    id: 'approval-phishing-drainer',
    name: 'Approval phishing / wallet drainer',
    category: 'theft',
    summary:
      'A victim signs a malicious token approval or permit (often on a phishing site); the drainer then transfers the victim\'s tokens using the approval, typically splitting a cut to the drainer-kit operator.',
    onChainIndicators: [
      'Victim token transfers initiated by a third-party spender (transferFrom)',
      'Several token types drained from one victim within minutes',
      'Proceeds split in a fixed ratio (e.g. 80/20 or 85/15) between affiliate and operator',
      'Operator addresses receive from many victims (fan-in)',
    ],
    confirmingData: ['Approval / Permit transactions on the victim address', 'Phishing domain linked to the spender contract'],
    examples: ['Inferno Drainer, Pink Drainer, Angel Drainer campaigns'],
  },
  {
    id: 'rug-pull',
    name: 'Rug pull / exit scam',
    category: 'fraud',
    summary:
      'Project insiders launch a token or protocol, attract deposits or liquidity, then withdraw the liquidity or drain the treasury and disappear.',
    onChainIndicators: [
      'Deployer or treasury removing liquidity from a DEX pool',
      'Large outflow from a project contract to insider wallets shortly after launch or a price spike',
      'Insider wallets funded from the same source as the deployer',
    ],
    confirmingData: ['Token contract, deployer and LP token history', 'Project marketing and team identity'],
    examples: ['Squid Game token (2021); numerous memecoin launches'],
  },
  {
    id: 'defi-exploit',
    name: 'DeFi / smart-contract exploit',
    category: 'theft',
    summary:
      'An attacker abuses a protocol bug (often with a flash loan) to extract funds, then quickly swaps and moves them before freezes or blacklisting.',
    onChainIndicators: [
      'Attacker address funded shortly beforehand, often from a mixer',
      'Very large inflow from a protocol contract in one or few transactions',
      'Immediate swaps of freezable stablecoins into ETH or other native assets',
      'Rapid onward movement to bridges or mixers',
    ],
    confirmingData: ['Protocol post-mortem', 'Exploit transaction call trace'],
    examples: ['Euler Finance (2023), Curve/Vyper (2023)'],
  },
  {
    id: 'key-compromise-hack',
    name: 'Private-key compromise / exchange hot-wallet hack',
    category: 'theft',
    summary:
      'Attackers gain control of private keys (hot wallet, multisig signer, bridge validator) and drain funds, followed by a fast, structured laundering playbook.',
    onChainIndicators: [
      'Large outflows from a single institutional wallet to new addresses',
      'Immediate fan-out across many addresses and assets',
      'Token swaps into ETH or BTC, then bridges and mixers',
    ],
    confirmingData: ['Victim institution incident report', 'Public attribution (e.g. FBI or ZachXBT reporting)'],
    examples: ['Bybit (2025, attributed to Lazarus), Ronin bridge (2022)'],
  },
  {
    id: 'address-poisoning',
    name: 'Address poisoning',
    category: 'fraud',
    summary:
      'An attacker sends zero-value or dust transfers from a look-alike address (same first and last characters) so the victim later copies the wrong address from their history.',
    onChainIndicators: [
      'Zero-value or dust transfers from an address visually similar to a real counterparty',
      'A later large transfer from the victim to the look-alike address',
    ],
    confirmingData: ['Victim\'s intended recipient address'],
    examples: ['Large USDT and WBTC losses reported in 2023-2024'],
  },
  {
    id: 'ransomware',
    name: 'Ransomware payment flow',
    category: 'fraud',
    summary:
      'Victims pay a ransom to an attacker-supplied address; funds are split between affiliate and ransomware operator and laundered through mixers, peel chains and exchanges.',
    onChainIndicators: [
      'Single large payment from a victim, often via an exchange withdrawal',
      'Affiliate/operator split in a fixed percentage',
      'Peel chains or mixer deposits afterwards',
    ],
    confirmingData: ['Ransom note payment address', 'Incident response report'],
    examples: ['Mostly BTC; Conti, LockBit ecosystems'],
  },
  {
    id: 'instant-exchanger',
    name: 'No-KYC swap service / instant exchanger / OTC',
    category: 'laundering',
    summary:
      'Funds are routed through high-risk swap services, nested exchanges or OTC desks that do little or no customer verification, to convert assets or reach fiat.',
    onChainIndicators: [
      'Transfers to service addresses that receive from many high-risk sources',
      'Asset conversion without a DEX swap in the graph (in one asset, out another from the service)',
    ],
    confirmingData: ['Attribution of the service', 'Sanctions or enforcement history of the service (e.g. Garantex)'],
    examples: ['Garantex (sanctioned 2022), various instant exchangers'],
  },
  {
    id: 'dex-asset-obfuscation',
    name: 'DEX swap asset obfuscation',
    category: 'evasion',
    summary:
      'Stolen tokens, especially freezable stablecoins like USDT and USDC, are swapped on DEXs into non-freezable assets to avoid issuer blacklisting and complicate tracing.',
    onChainIndicators: [
      'Stablecoin inflows immediately followed by DEX router interactions',
      'Asset out differs from asset in at the same address within a short window',
    ],
    confirmingData: ['DEX swap events (the graph may show only transfers, not the swap call)'],
    examples: ['Standard step in most large hacks since 2022'],
  },
  {
    id: 'sanctions-exposure',
    name: 'Sanctioned entity exposure',
    category: 'evasion',
    summary:
      'Direct or indirect transfers to or from addresses on sanctions lists (e.g. OFAC SDN crypto addresses), creating legal exposure regardless of the underlying crime.',
    onChainIndicators: ['Counterparties matching published sanctioned addresses'],
    confirmingData: ['Current sanctions list lookup for every counterparty in the graph'],
    examples: ['OFAC designations of Tornado Cash (2022, later delisted), Garantex, Lazarus-linked addresses'],
  },
];

export const TYPOLOGY_IDS = TYPOLOGIES.map((t) => t.id);

export function renderTypologyLibrary(): string {
  return TYPOLOGIES.map(
    (t) =>
      `### ${t.name} [id: ${t.id}] (${t.category})\n${t.summary}\n` +
      `On-chain indicators:\n${t.onChainIndicators.map((i) => `- ${i}`).join('\n')}\n` +
      `Needed to confirm:\n${t.confirmingData.map((i) => `- ${i}`).join('\n')}\n` +
      `Known examples: ${t.examples.join('; ')}`,
  ).join('\n\n');
}
