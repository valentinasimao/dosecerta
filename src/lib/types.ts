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
  /** Units on hand right now. */
  stock: number
  packageSize?: number
  /** Warn this many days before running out. */
  refillDays: number
  barcode?: string
  notes?: string
  prices: PriceRecord[]
  createdAt: string
}

export interface DoseLog {
  id: string
  medId: string
  date: string // YYYY-MM-DD
  time: string // HH:MM (the scheduled time)
  status: 'taken' | 'skipped'
  at: string // ISO, when it was recorded
}

export interface State {
  version: 1
  profiles: Profile[]
  /** A profile id, or 'all'. */
  activeProfileId: string
  meds: Medication[]
  logs: DoseLog[]
  settings: { notify: boolean }
}
