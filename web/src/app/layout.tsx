import type { Metadata } from 'next';
import './globals.css';
import { StellarWalletProvider } from '@/components/stellar-wallet-provider';
import { AppShell } from '@/components/app-shell';

export const metadata: Metadata = {
  title: 'Nogah — African banks, settled on Stellar.',
  description:
    'Direct African bank and mobile money transfers into native Stellar Mainnet Circle USDC, guarded by Soroban smart contracts and SEP-2 Confirmation of Payee.',
  metadataBase: new URL('https://nogah.xyz'),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>
        <StellarWalletProvider>
          <AppShell>{children}</AppShell>
        </StellarWalletProvider>
      </body>
    </html>
  );
}
