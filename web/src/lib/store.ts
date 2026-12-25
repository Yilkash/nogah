import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface StoredHandle {
  handle: string;
  displayName: string;
  category: string;
  accountId: string;
  email?: string;
  verified: boolean;
  network: 'mainnet' | 'testnet';
  createdAt: string;
}

export interface MerchantProduct {
  id: string;
  name: string;
  category?: string;
  priceUsdc: number;
  description: string;
  imageUrl?: string;
}

export interface MerchantShop {
  id: string;
  slug: string;
  handle: string;
  name: string;
  category: string;
  city: string;
  payoutAddress: string;
  verified: boolean;
  escrowMinutes: number;
  products: MerchantProduct[];
  createdAt: string;
}

export interface StoredOrder {
  id: string;
  shopSlug: string;
  merchantHandle: string;
  merchantName: string;
  payoutAddress: string;
  item: string;
  amountUsdc: number;
  assetPaid: 'USDC' | 'XLM' | 'NGN';
  status: 'pending' | 'escrowed' | 'settled' | 'refunded';
  network: 'mainnet' | 'testnet';
  txHash?: string;
  escrowId?: string;
  payer?: string;
  verifiedOnChain?: boolean;
  createdAt: string;
}

export interface StoredX402Payment {
  id: string;
  amountNgn: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  rateNgnPerUsd: number;
  destinationBaseUsdcMinor: string;
  switchReference?: string;
  switchDepositAddress?: string;
  originNetworkFilter?: string;
  status: 'unquoted' | 'quoted' | 'settled' | 'failed';
  originNetwork?: string;
  originTxHash?: string;
  destinationTxHash?: string;
  createdAt: string;
  settledAt?: string;
}

export interface NogahDatabase {
  handles: StoredHandle[];
  shops: MerchantShop[];
  orders: StoredOrder[];
  processedWebhooks: string[];
  x402Payments: StoredX402Payment[];
  x402ConsumedKeys: string[];
}

function ensureWritableDir(dir: string): string | null {
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.accessSync(dir, fs.constants.W_OK);
    return dir;
  } catch {
    return null;
  }
}

function resolveDataDir(): string {
  const configured = (process.env.NOGAH_DATA_DIR || process.env.STELPAY_DATA_DIR)?.trim();
  const candidates = [
    configured || null,
    path.join(process.cwd(), 'data'),
    path.join(os.tmpdir(), 'nogah-data'),
  ].filter((d): d is string => Boolean(d));

  for (const dir of candidates) {
    const ok = ensureWritableDir(dir);
    if (ok) return ok;
  }
  throw new Error('Nogah could not find a writable data directory.');
}

// Registered demo merchant payout account (live on Stellar Testnet PayeeRegistry;
// override via NEXT_PUBLIC_MERCHANT_PAYOUT_G when pointing seeded shops to a Mainnet treasury).
const DEFAULT_DEMO_MERCHANT_G =
  process.env.NEXT_PUBLIC_MERCHANT_PAYOUT_G?.trim() ||
  'GBA4KE5JI3UHNZX64UWFX2NHYM7ICFI4CDRXQ7VHB3GDFW6L7IXOBJBU';

function createSeedDatabase(): NogahDatabase {
  const now = new Date().toISOString();
  return {
    handles: [
      {
        handle: 'kola_shop',
        displayName: 'Kola Provisions Lagos',
        category: 'Grocery',
        accountId: DEFAULT_DEMO_MERCHANT_G,
        verified: true,
        network: 'mainnet',
        createdAt: now,
      },
      {
        handle: 'mama_put',
        displayName: 'Mama Put Kitchen',
        category: 'Food & Dining',
        accountId: DEFAULT_DEMO_MERCHANT_G,
        verified: true,
        network: 'mainnet',
        createdAt: now,
      },
      {
        handle: 'jos_tech',
        displayName: 'Jos Hardware & Fiber',
        category: 'Electronics',
        accountId: DEFAULT_DEMO_MERCHANT_G,
        verified: true,
        network: 'mainnet',
        createdAt: now,
      },
      {
        handle: 'shady_fx',
        displayName: 'Unverified Vendor',
        category: 'Other',
        accountId: DEFAULT_DEMO_MERCHANT_G,
        verified: false,
        network: 'testnet',
        createdAt: now,
      },
    ],
    shops: [
      {
        id: 'shop-kola',
        slug: 'kola-provisions',
        handle: 'kola_shop',
        name: 'Kola Provisions Lagos',
        category: 'Grocery',
        city: 'Lagos, Nigeria',
        payoutAddress: DEFAULT_DEMO_MERCHANT_G,
        verified: true,
        escrowMinutes: 60,
        createdAt: now,
        products: [
          {
            id: 'prod-1',
            name: 'Weekly Pantry Box',
            category: 'Pantry',
            priceUsdc: 18.5,
            description: 'Rice, garri, groundnut oil, and spices — same-day Lagos dispatch.',
            imageUrl: '/shop/pantry-box.jpg',
          },
          {
            id: 'prod-2',
            name: 'Arabica Roast Beans (500g)',
            category: 'Coffee',
            priceUsdc: 9.0,
            description: 'Freshly roasted single-origin highland coffee.',
            imageUrl: '/shop/arabica-coffee.jpg',
          },
          {
            id: 'prod-3',
            name: 'Household Essentials Pack',
            category: 'Essentials',
            priceUsdc: 12.0,
            description: 'Everyday staples packed for home or office delivery.',
            imageUrl: '/shop/household-pack.jpg',
          },
        ],
      },
      {
        id: 'shop-mamaput',
        slug: 'mama-put-kitchen',
        handle: 'mama_put',
        name: 'Mama Put Kitchen',
        category: 'Food & Dining',
        city: 'Abuja, Nigeria',
        payoutAddress: DEFAULT_DEMO_MERCHANT_G,
        verified: true,
        escrowMinutes: 60,
        createdAt: now,
        products: [
          {
            id: 'prod-4',
            name: 'Smoky Jollof & Grilled Chicken',
            category: 'Meals',
            priceUsdc: 6.5,
            description: 'Served hot with fried plantain and coleslaw.',
            imageUrl: '/shop/jollof-bowl.jpg',
          },
          {
            id: 'prod-5',
            name: 'Team Lunch Platter (5 pax)',
            category: 'Catering',
            priceUsdc: 28.0,
            description: 'Office meal bundle with 60-minute buyer delivery protection.',
            imageUrl: '/shop/lunch-platter.jpg',
          },
        ],
      },
      {
        id: 'shop-jostech',
        slug: 'jos-hardware',
        handle: 'jos_tech',
        name: 'Jos Hardware & Fiber',
        category: 'Electronics',
        city: 'Jos, Nigeria',
        payoutAddress: DEFAULT_DEMO_MERCHANT_G,
        verified: true,
        escrowMinutes: 60,
        createdAt: now,
        products: [
          {
            id: 'prod-6',
            name: '65W GaN USB-C Charger',
            category: 'Charging',
            priceUsdc: 22.0,
            description: 'Dual-port fast laptop & phone adapter with 6-month warranty.',
            imageUrl: '/shop/gan-charger.jpg',
          },
          {
            id: 'prod-7',
            name: 'Monthly Fiber Top-Up',
            category: 'Internet',
            priceUsdc: 15.0,
            description: 'Unlimited 50 Mbps broadband renewal — supports capped recurring pay.',
            imageUrl: '/shop/fiber-router.jpg',
          },
        ],
      },
    ],
    orders: [
      {
        id: 'ord-demo-101',
        shopSlug: 'kola-provisions',
        merchantHandle: 'kola_shop',
        merchantName: 'Kola Provisions Lagos',
        payoutAddress: DEFAULT_DEMO_MERCHANT_G,
        item: 'Weekly Pantry Box',
        amountUsdc: 18.5,
        assetPaid: 'USDC',
        status: 'settled',
        network: 'testnet',
        verifiedOnChain: true,
        createdAt: now,
      },
    ],
    processedWebhooks: [],
    x402Payments: [],
    x402ConsumedKeys: [],
  };
}

function dbPath(): string {
  return path.join(resolveDataDir(), 'nogah-db.json');
}

export function readDb(): NogahDatabase {
  const file = dbPath();
  if (!fs.existsSync(file)) {
    const seed = createSeedDatabase();
    writeDb(seed);
    return seed;
  }
  const raw = fs.readFileSync(file, 'utf8');
  let parsed: Partial<NogahDatabase>;
  try {
    parsed = JSON.parse(raw) as Partial<NogahDatabase>;
  } catch (err) {
    // Fail closed rather than silently overwriting a corrupted data file with seed data.
    throw new Error(
      `Nogah database file at ${file} is unreadable or corrupted: ${
        err instanceof Error ? err.message : 'parse error'
      }`
    );
  }
  const seed = createSeedDatabase();
  const seedProductsById = new Map<string, MerchantProduct>();
  for (const s of seed.shops) {
    for (const p of s.products) seedProductsById.set(p.id, p);
  }
  const hydratedShops = Array.isArray(parsed.shops)
    ? parsed.shops.map((shop) => ({
        ...shop,
        products: Array.isArray(shop.products)
          ? shop.products.map((prod) => {
              const fallback = seedProductsById.get(prod.id);
              return {
                ...prod,
                category: prod.category || fallback?.category,
                imageUrl: prod.imageUrl || fallback?.imageUrl,
              };
            })
          : [],
      }))
    : seed.shops;

  return {
    handles: Array.isArray(parsed.handles) ? parsed.handles : seed.handles,
    shops: hydratedShops,
    orders: Array.isArray(parsed.orders) ? parsed.orders : seed.orders,
    processedWebhooks: Array.isArray(parsed.processedWebhooks) ? parsed.processedWebhooks : [],
    x402Payments: Array.isArray(parsed.x402Payments) ? parsed.x402Payments : [],
    x402ConsumedKeys: Array.isArray(parsed.x402ConsumedKeys) ? parsed.x402ConsumedKeys : [],
  };
}

export function writeDb(db: NogahDatabase): void {
  const file = dbPath();
  const tmp = `${file}.${process.pid}.${crypto.randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

let writeQueue: Promise<void> = Promise.resolve();

/**
 * Serializes same-process read-modify-write mutations to prevent lost updates
 * under concurrent requests.
 */
export async function mutateDb<T>(mutator: (db: NogahDatabase) => T | Promise<T>): Promise<T> {
  let result!: T;
  const next = writeQueue.then(async () => {
    const db = readDb();
    result = await mutator(db);
    writeDb(db);
  });
  writeQueue = next.catch(() => {});
  await next;
  return result;
}
