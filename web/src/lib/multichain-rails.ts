export interface StellarMultichainRail {
  id: string;
  chain: string;
  chainShort: string;
  badge: string;
  token: 'USDC' | 'USDT';
  networkLabel: string;
  assetId: string;
  decimals: number;
  minUsd: number;
  defaultUsd: number;
  etaLabel: string;
  isEvm: boolean;
  fallbackRefundAddress: string;
}

const FALLBACK_EVM_REFUND = '0x000000000000000000000000000000000000dEaD';
const FALLBACK_TRON_REFUND = 'T9yD14Nj9j7xAB4dbGeiX9h8unkKHxuWwb';
const FALLBACK_SOL_REFUND = '11111111111111111111111111111111';

export const STELLAR_MULTICHAIN_RAILS: readonly StellarMultichainRail[] = [
  {
    id: 'base-usdc',
    chain: 'Base',
    chainShort: 'BASE',
    badge: 'BASE',
    token: 'USDC',
    networkLabel: 'Base Mainnet',
    assetId: 'nep141:base-0x833589fcd6edb6e08f4c7c32d4f71b54bda02913.omft.near',
    decimals: 6,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~30s',
    isEvm: true,
    fallbackRefundAddress: FALLBACK_EVM_REFUND,
  },
  {
    id: 'arb-usdc',
    chain: 'Arbitrum',
    chainShort: 'ARB',
    badge: 'ARB',
    token: 'USDC',
    networkLabel: 'Arbitrum One',
    assetId: 'nep141:arb-0xaf88d065e77c8cc2239327c5edb3a432268e5831.omft.near',
    decimals: 6,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~30s',
    isEvm: true,
    fallbackRefundAddress: FALLBACK_EVM_REFUND,
  },
  {
    id: 'bsc-usdt',
    chain: 'BNB Chain',
    chainShort: 'BSC',
    badge: 'BNB',
    token: 'USDT',
    networkLabel: 'BEP-20',
    assetId: 'nep141:bnb-0x55d398326f99059ff775485246999027b3197955.omdep.near',
    decimals: 18,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~30s',
    isEvm: true,
    fallbackRefundAddress: FALLBACK_EVM_REFUND,
  },
  {
    id: 'bsc-usdc',
    chain: 'BNB Chain',
    chainShort: 'BSC',
    badge: 'BNB',
    token: 'USDC',
    networkLabel: 'BEP-20',
    assetId: 'nep141:bnb-0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d.omdep.near',
    decimals: 18,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~30s',
    isEvm: true,
    fallbackRefundAddress: FALLBACK_EVM_REFUND,
  },
  {
    id: 'tron-usdt',
    chain: 'TRON',
    chainShort: 'TRON',
    badge: 'TRX',
    token: 'USDT',
    networkLabel: 'TRC-20',
    assetId: 'nep141:tron-d28a265909efecdcee7c5028585214ea0b96f015.omft.near',
    decimals: 6,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~45s',
    isEvm: false,
    fallbackRefundAddress: FALLBACK_TRON_REFUND,
  },
  {
    id: 'pol-usdc',
    chain: 'Polygon',
    chainShort: 'POL',
    badge: 'POL',
    token: 'USDC',
    networkLabel: 'Polygon PoS',
    assetId: 'nep141:pol-0x3c499c542cef5e3811e1192ce70d8cc03d5c3359.omdep.near',
    decimals: 6,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~30s',
    isEvm: true,
    fallbackRefundAddress: FALLBACK_EVM_REFUND,
  },
  {
    id: 'sol-usdc',
    chain: 'Solana',
    chainShort: 'SOL',
    badge: 'SOL',
    token: 'USDC',
    networkLabel: 'Solana Mainnet',
    assetId: 'nep141:sol-5ce3bf3a31af18be40ba30f721101b4341690186.omft.near',
    decimals: 6,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~30s',
    isEvm: false,
    fallbackRefundAddress: FALLBACK_SOL_REFUND,
  },
  {
    id: 'op-usdc',
    chain: 'Optimism',
    chainShort: 'OP',
    badge: 'OP',
    token: 'USDC',
    networkLabel: 'OP Mainnet',
    assetId: 'nep245:v2_1.omni.hot.tg:10_A2ewyUyDp6qsue1jqZsGypkCxRJ',
    decimals: 6,
    minUsd: 2,
    defaultUsd: 10,
    etaLabel: '~30s',
    isEvm: true,
    fallbackRefundAddress: FALLBACK_EVM_REFUND,
  },
] as const;

export function findStellarMultichainRail(id?: string | null): StellarMultichainRail | null {
  if (!id) return null;
  return STELLAR_MULTICHAIN_RAILS.find((r) => r.id === id) || null;
}
