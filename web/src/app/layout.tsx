import type { Metadata } from 'next';
import { Geist_Mono, Public_Sans } from 'next/font/google';
import './globals.css';
import { StellarWalletProvider } from '@/components/stellar-wallet-provider';
import { AppShell } from '@/components/app-shell';

const publicSans = Public_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-public-sans',
  display: 'swap',
});

const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Nogah | Any chain or African bank, settled on Stellar',
  description:
    'Move USDC and USDT from seven blockchains or African banks and mobile money onto Stellar Mainnet, and pay 367 Nigerian banks with zero XLM.',
  metadataBase: new URL('https://nogah.xyz'),
  icons: { icon: '/icon.svg' },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initialPrivyAppId = (
    process.env.NEXT_PUBLIC_PRIVY_APP_ID ||
    process.env.PRIVY_APP_ID ||
    ''
  ).trim();

  return (
    <html
      lang="en"
      className={`${publicSans.variable} ${geistMono.variable}`}
    >
      <body>
        <StellarWalletProvider initialPrivyAppId={initialPrivyAppId || null}>
          <AppShell>{children}</AppShell>
        </StellarWalletProvider>
      </body>
    </html>
  );
}
