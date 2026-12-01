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
  /** V0.4: treatment archived — hidden from today, alerts and calendar; history kept. */
  archivedAt?: string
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
  /** V0.4: prescribed quantity per take when the dose was recorded. */
  dose?: number
  /** V0.4: units actually removed from stock (can be less than `dose` if stock ran short). Undo puts back exactly this. */
  deducted?: number
}

/** Why stock changed. Every change to `Medication.stock` writes one ledger entry (V0.4). */
export type StockReason =
  | 'compra' // purchase registered
  | 'remocao-compra' // a registered purchase was removed
  | 'ajuste' // person corrected the count
  | 'edicao' // stock changed in the edit form
  | 'inicial' // stock when the medication was added
  | 'dose' // dose taken
  | 'dose-desfeita' // a taken dose was undone
  | 'perda' // lost / damaged
  | 'vencido' // expired and discarded

/** One entry in the stock ledger. */
export interface StockEvent {
  id: string
  medId: string
  at: string // ISO
  delta: number
  reason: StockReason
  /** Stock after the change. */
  stockAfter: number
  /** Stock before the change (V0.4). */
  stockBefore?: number
  /** For 'dose' / 'dose-desfeita': the dose log entry. */
  doseLogId?: string
  /** For 'compra' / 'remocao-compra': the purchase record. */
  priceId?: string
  /** 'dose-desfeita' of a pre-V0.4 dose: the amount removed then is unknown, so stock was not changed (audit MEDIUM-02). */
  legado?: boolean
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
    /** V0.4: when the last backup file was made, for the reminder. */
    lastBackupAt?: string
    backupSnoozeUntil?: string
    /** V0.4: notifications show "Hora do remédio" without the name (default true). */
    notifyPrivate?: boolean
    /** V0.4: onboarding finished or skipped. */
    onboarded?: boolean
    /** V0.4 (native app): ask for biometrics/device PIN to open. */
    appLock?: boolean
  }
}
