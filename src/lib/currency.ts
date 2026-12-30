export type CurrencyCode = 'USD' | 'EGP' | 'SAR' | 'AED';

export interface CurrencyConfig {
  code: CurrencyCode;
  label: string;
  shortLabel: string;
  symbol: string;
  rateFromUsd: number;
  decimals: number;
}

// Reference benchmark rates (approx. late Dec 2026: CBE USD/EGP ~53.8, USD/SAR 3.75 peg, USD/AED 3.6725 peg)
export const CURRENCIES: CurrencyConfig[] = [
  {
    code: 'USD',
    label: 'الدولار الأمريكي',
    shortLabel: 'USD',
    symbol: '$',
    rateFromUsd: 1,
    decimals: 2,
  },
  {
    code: 'EGP',
    label: 'الجنيه المصري',
    shortLabel: 'EGP',
    symbol: 'ج.م',
    rateFromUsd: 53.8,
    decimals: 0,
  },
  {
    code: 'SAR',
    label: 'الريال السعودي',
    shortLabel: 'SAR',
    symbol: 'ر.س',
    rateFromUsd: 3.75,
    decimals: 2,
  },
  {
    code: 'AED',
    label: 'الدرهم الإماراتي',
    shortLabel: 'AED',
    symbol: 'د.إ',
    rateFromUsd: 3.6725,
    decimals: 2,
  },
];

export const CURRENCY_MAP: Record<CurrencyCode, CurrencyConfig> = {
  USD: CURRENCIES[0],
  EGP: CURRENCIES[1],
  SAR: CURRENCIES[2],
  AED: CURRENCIES[3],
};

export type CurrencyRates = Record<CurrencyCode, number>;

export const DEFAULT_CURRENCY_RATES: CurrencyRates = {
  USD: 1,
  EGP: 53.8,
  SAR: 3.75,
  AED: 3.6725,
};

export function buildCurrencyRates(rates?: {
  egpRate?: number;
  sarRate?: number;
  aedRate?: number;
} | null): CurrencyRates {
  if (!rates) return DEFAULT_CURRENCY_RATES;
  return {
    USD: 1,
    EGP: rates.egpRate && rates.egpRate > 0 ? rates.egpRate : DEFAULT_CURRENCY_RATES.EGP,
    SAR: rates.sarRate && rates.sarRate > 0 ? rates.sarRate : DEFAULT_CURRENCY_RATES.SAR,
    AED: rates.aedRate && rates.aedRate > 0 ? rates.aedRate : DEFAULT_CURRENCY_RATES.AED,
  };
}

// Base reference value per credit derived from the starter package (500 credits = $4.99)
export const BASE_USD_CENTS_PER_CREDIT = 499 / 500;

export function convertUsdCents(
  usdCents: number,
  currency: CurrencyCode,
  rates?: CurrencyRates,
): number {
  const rate = rates ? rates[currency] : CURRENCY_MAP[currency].rateFromUsd;
  return (usdCents / 100) * rate;
}

export function formatCurrencyFromCents(
  usdCents: number,
  currency: CurrencyCode,
  options?: { unitDecimals?: number; rates?: CurrencyRates },
): string {
  const cfg = CURRENCY_MAP[currency];
  const amount = convertUsdCents(usdCents, currency, options?.rates);
  const decimals = options?.unitDecimals ?? cfg.decimals;
  const formatted = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(amount);

  if (currency === 'USD') {
    return `$${formatted}`;
  }
  return `${formatted} ${cfg.symbol}`;
}

export function formatAllCurrenciesCompact(
  usdCents: number,
  rates?: CurrencyRates,
): string {
  return CURRENCIES.map((c) =>
    formatCurrencyFromCents(usdCents, c.code, { rates }),
  ).join(' · ');
}

export function isCurrencyCode(value: string | null): value is CurrencyCode {
  return value === 'USD' || value === 'EGP' || value === 'SAR' || value === 'AED';
}
