import type { Metadata } from 'next';
import { Familjen_Grotesk, IBM_Plex_Sans, JetBrains_Mono } from 'next/font/google';
import './globals.css';
import { StellarWalletProvider } from '@/components/stellar-wallet-provider';
import { AppShell } from '@/components/app-shell';

const familjen = Familjen_Grotesk({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-familjen',
  display: 'swap',
});

const ibmPlex = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex',
  display: 'swap',
});

const jetbrains = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains',
  display: 'swap',
});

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
    <html
      lang="en"
      className={`${familjen.variable} ${ibmPlex.variable} ${jetbrains.variable}`}
    >
      <body>
        <StellarWalletProvider>
          <AppShell>{children}</AppShell>
        </StellarWalletProvider>
      </body>
    </html>
  );
}
