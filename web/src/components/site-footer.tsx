import Link from 'next/link';
import { STELLAR_NETWORKS, explorerContractUrl } from '@/lib/stellar';

export function SiteFooter() {
  const testnetRegistry = STELLAR_NETWORKS.testnet.registryContractId;
  const testnetVault = STELLAR_NETWORKS.testnet.vaultContractId;

  return (
    <footer className="no-print border-t border-[#e6e4de] bg-white">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between">
        <div>
          <div className="flex items-center gap-2 font-display text-base font-semibold text-[#111315]">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-[#0a5c4a] text-xs font-bold text-white">
              S
            </span>
            StelPay · stelpay.xyz
          </div>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-[#5b626b]">
            Built natively on Stellar Mainnet USDC, Horizon DEX Path Payments, SEP-2 Federation,
            SEP-7 QR, Fee-Bump Sponsorship, and Soroban Rust smart contracts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#4a5159]">
          <Link href="/app" className="hover:text-[#0a5c4a]">
            Wallet
          </Link>
          <Link href="/ai" className="hover:text-[#0a5c4a]">
            AI Guard
          </Link>
          <Link href="/shops" className="hover:text-[#0a5c4a]">
            Shops
          </Link>
          <Link href="/proof" className="hover:text-[#0a5c4a]">
            On-Chain Proof
          </Link>
          {testnetRegistry ? (
            <a
              href={explorerContractUrl(testnetRegistry, 'testnet')}
              target="_blank"
              rel="noreferrer"
              className="font-mono hover:text-[#0a5c4a]"
            >
              PayeeRegistry ↗
            </a>
          ) : null}
          {testnetVault ? (
            <a
              href={explorerContractUrl(testnetVault, 'testnet')}
              target="_blank"
              rel="noreferrer"
              className="font-mono hover:text-[#0a5c4a]"
            >
              SpendPolicyVault ↗
            </a>
          ) : null}
        </div>
      </div>
    </footer>
  );
}
