export interface Profile {
  id: string
  name: string
  color: string
}

export type UnitKind =
  | 'comprimido'
  | 'capsula'
  | 'seringa'
  | 'ml'
  | 'gota'
  | 'sache'
  | 'aplicacao'
  | 'ampola'
  | 'frasco'
  | 'dose'
  | 'adesivo'
  | 'caneta'
  | 'unidade'

/** A price someone saw or paid. `bought: true` also added stock. */
export interface PriceRecord {
  id: string
  date: string // ISO
  store: string
  price: number // total paid, R$
  units: number // units in what was bought (e.g. 6 seringas)
  bought: boolean
}

export interface Medication {
  id: string
  profileId: string
  name: string
  activeIngredient?: string
  strength?: string // e.g. "40 mg/0,4 mL"
  unit: UnitKind
  /** Units per take, exactly as prescribed. */
  dosePerTake: number
  /** Times of day, "HH:MM". */
  times: string[]
  /** 0 = Sunday … 6 = Saturday. Empty = every day. */
  daysOfWeek: number[]
  /** YYYY-MM-DD. Absent = started before it was registered. */
  startDate?: string
  /** YYYY-MM-DD, last day of a temporary treatment. Absent = continuous. */
  endDate?: string
  /** Units on hand right now. */
  stock: number
  packageSize?: number
  /** Warn this many days before running out. */
  refillDays: number
  /** First barcode (kept for V0.1 data and backups). */
  barcode?: string
  /** All barcodes known for this medication — packages from different batches/suppliers can differ. */
  barcodes?: string[]
  /** The official catalogue presentation this medication was matched to, if any. */
  catalogo?: CatalogRef
  notes?: string
  prices: PriceRecord[]
  createdAt: string
}

export interface CatalogRef {
  /** CMED GGREM code of the presentation. */
  id: string
  produto: string
  apresentacao: string
  laboratorio?: string
  /** Catalogue version the match was made with. */
  versao?: string
}

export interface DoseLog {
  id: string
  medId: string
  date: string // YYYY-MM-DD
  time: string // HH:MM (the scheduled time)
  status: 'taken' | 'skipped'
  at: string // ISO, when it was recorded
}

/** Stock changes other than doses (doses are in the dose log). */
export interface StockEvent {
  id: string
  medId: string
  at: string // ISO
  delta: number
  reason: 'compra' | 'ajuste' | 'remocao-compra'
  /** Stock after the change. */
  stockAfter: number
}

/**
 * A price the person saw or paid for an official catalogue presentation, recorded without
 * having to add the medication to their treatment (e.g. from a pharmacy visit or an Instagram post).
 * Kept on the device. Designed so it can later be shared, opt-in, as a community report.
 */
export interface PriceReport {
  id: string
  catalogId: string
  ean?: string
  store: string
  /** Units in what was priced (e.g. 6 seringas). */
  units: number
  /** Total, in centavos. */
  priceCents: number
  /** YYYY-MM-DD the price was seen or paid. */
  date: string
  paid: boolean
  /** Optional, coarse: city/UF only. Never an address. */
  region?: string
  createdAt: string
}

export interface State {
  version: 1
  profiles: Profile[]
  /** A profile id, or 'all'. */
  activeProfileId: string
  meds: Medication[]
  logs: DoseLog[]
  /** Added in V0.3 — absent in older data and backups. */
  reports?: PriceReport[]
  /** Added in V0.3. */
  stockEvents?: StockEvent[]
  settings: {
    notify: boolean
    /** ICMS rate used to show the regulated maximum price (PMC) — depends on the state. */
    icms?: string
    /** Only the first 5 digits are kept (region), used by providers that price by CEP. */
    cep?: string
    /** Calendar export: generic titles without medicine names or notes. */
    icsPrivate?: boolean
  }
}
