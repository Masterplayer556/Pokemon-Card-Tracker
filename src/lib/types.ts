// Gemeinsame Typen für App und täglichen Job.

export type Lang = 'de' | 'en' | 'ja' | 'zh-tw' | 'zh-cn'
export type Market = 'intl' | 'ja' | 'zh-tw' | 'zh-cn'
export type Currency = 'CHF' | 'EUR' | 'USD'
export type Condition = 'MT' | 'NM' | 'EX' | 'GD' | 'LP' | 'PL' | 'PO'

export const LANGS: Lang[] = ['de', 'en', 'ja', 'zh-tw', 'zh-cn']
export const CURRENCIES: Currency[] = ['CHF', 'EUR', 'USD']
export const CONDITIONS: Condition[] = ['MT', 'NM', 'EX', 'GD', 'LP', 'PL', 'PO']

export const LANG_LABEL: Record<Lang, string> = {
  de: 'Deutsch',
  en: 'Englisch',
  ja: 'Japanisch',
  'zh-tw': 'Chinesisch (traditionell)',
  'zh-cn': 'Chinesisch (vereinfacht)',
}

export const LANG_SHORT: Record<Lang, string> = {
  de: 'DE',
  en: 'EN',
  ja: 'JP',
  'zh-tw': 'TW',
  'zh-cn': 'CN',
}

export const CONDITION_LABEL: Record<Condition, string> = {
  MT: 'Mint',
  NM: 'Near Mint',
  EX: 'Excellent',
  GD: 'Good',
  LP: 'Light Played',
  PL: 'Played',
  PO: 'Poor',
}

export const DEFAULT_CONDITION_FACTORS: Record<Condition, number> = {
  MT: 1,
  NM: 1,
  EX: 0.85,
  GD: 0.7,
  LP: 0.6,
  PL: 0.45,
  PO: 0.3,
}

export const DEFAULT_LANG_FACTORS: Record<Lang, number> = {
  de: 1,
  en: 1,
  ja: 1,
  'zh-tw': 1,
  'zh-cn': 1,
}

/** DE und EN teilen sich bei Cardmarket/TCGplayer dieselben Produkte. */
export function marketOf(lang: Lang): Market {
  return lang === 'de' || lang === 'en' ? 'intl' : lang
}

/** Sprache, über die TCGdex-Preise und Varianten für einen Markt geholt werden. */
export function priceLangOf(market: Market): Lang {
  return market === 'intl' ? 'en' : market
}

export function isLang(v: unknown): v is Lang {
  return typeof v === 'string' && (LANGS as string[]).includes(v)
}

/** Wechselkurse mit Basis EUR: 1 EUR = chf CHF = usd USD. */
export interface Fx {
  day: string
  chf: number
  usd: number
}

export interface VariantOption {
  key: string
  label: string
}

export interface ItemRow {
  id: string
  user_id: string
  card_id: string
  lang: Lang
  set_id: string
  variant: string
  condition: Condition
  purchase_price: number | null
  purchase_currency: Currency
  purchase_date: string | null
  purchase_fx_chf: number | null
  purchase_fx_usd: number | null
  sale_price: number | null
  sale_currency: Currency | null
  sale_date: string | null
  sale_fx_chf: number | null
  sale_fx_usd: number | null
  note: string | null
  photo_path: string | null
  created_at: string
  updated_at: string
}

export interface CardRow {
  card_id: string
  lang: Lang
  set_id: string
  local_id: string
  name: string
  rarity: string | null
  image: string | null
  image_lang: string | null
  variants: VariantOption[]
  updated_at?: string
}

export interface PriceFields {
  cm_trend: number | null
  cm_avg: number | null
  cm_low: number | null
  cm_avg1: number | null
  cm_avg7: number | null
  cm_avg30: number | null
  tcp_market: number | null
  tcp_low: number | null
  tcp_mid: number | null
  tcp_high: number | null
  cm_updated: string | null
  tcp_updated: string | null
}

export interface PriceRow extends PriceFields {
  card_id: string
  market: Market
  variant: string
  set_id: string
  specific: boolean
  fetched_at?: string
  // nur aus der View ct_my_prices
  day_7d?: string | null
  cm_trend_7d?: number | null
  tcp_market_7d?: number | null
  day_30d?: string | null
  cm_trend_30d?: number | null
  tcp_market_30d?: number | null
}

export interface SetCard {
  id: string
  localId: string
  name: string
  image?: string | null
}

export interface SetRow {
  set_id: string
  lang: Lang
  name: string
  serie_id: string | null
  serie_name: string | null
  release_date: string | null
  logo: string | null
  symbol: string | null
  official: number | null
  total: number | null
  cards?: SetCard[]
  updated_at?: string
}

export interface ManualPriceRow {
  user_id?: string
  card_id: string
  lang: Lang
  variant: string
  price: number
  currency: Currency
  updated_at?: string
}

export interface SettingsRow {
  user_id?: string
  currency: Currency
  condition_factors: Record<Condition, number>
  lang_factors: Record<Lang, number>
}

export interface SnapshotRow {
  user_id?: string
  day: string
  value_eur: number
  value_chf: number
  value_usd: number
  invested_eur: number
  invested_chf: number
  invested_usd: number
  items: number
  priced: number
}

export interface HistoryRow {
  card_id: string
  market: Market
  variant: string
  day: string
  cm_trend: number | null
  cm_avg1: number | null
  cm_avg7: number | null
  cm_avg30: number | null
  cm_low: number | null
  tcp_market: number | null
}

export interface PsaRow {
  card_id: string
  market: 'intl' | 'ja'
  day: string
  raw: number | null
  psa8: number | null
  psa9: number | null
  psa10: number | null
  currency: Currency
  source: string
}

export interface JobRunRow {
  id: number
  job: string
  started_at: string
  finished_at: string | null
  status: 'running' | 'ok' | 'warning' | 'error'
  stats: Record<string, unknown>
  error: string | null
}
