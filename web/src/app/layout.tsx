import type { Metadata } from 'next';
import './globals.css';
import { StellarWalletProvider } from '@/components/stellar-wallet-provider';
import { SiteHeader } from '@/components/site-header';
import { SiteFooter } from '@/components/site-footer';

export const metadata: Metadata = {
  title: 'StelPay — African Fiat Rails & Guardrailed AI Payments on Stellar',
  description:
    'Native Stellar Mainnet USDC banking, SEP-2 Confirmation of Payee, Soroban SpendPolicyVault AI spending limits, 60-minute escrow, and 2-line merchant checkout.',
  metadataBase: new URL('https://stelpay.xyz'),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col bg-[#fbfbfa] text-[#111315] antialiased">
        <StellarWalletProvider>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </StellarWalletProvider>
      </body>
    </html>
  );
}
