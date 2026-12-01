import { useState } from 'react'
import { SafetyNote } from './ui'
import { barcodesOf, dateKey, fmtNumber, parseQty, UNIT_OPTIONS, unitName, WEEKDAYS } from '@/lib/calc'
import { titleCase } from '@/lib/catalog/catalog'
import type { CatalogItem } from '@/lib/catalog/types'
import { presentationCount } from '@/lib/units'
import { identityChanged, LIMITS, uid, useAppState } from '@/lib/store'
import type { Medication, UnitKind } from '@/lib/types'

/** What the catalogue can fill in. Never dose, times or stock — those come from the prescription and the person. */
export function prefillFromCatalog(item: CatalogItem) {
  const ap = item.apresentacao
  const count = presentationCount(item)
  return {
    name: `${titleCase(item.produto)}${ap.dosagem ? ' ' + titleCase(ap.dosagem) : ''}`,
    activeIngredient: item.substancias.map((x) => x.toLowerCase()).join(' + '),
    strength: titleCase(ap.concentracao ?? ap.dosagem ?? ''),
    unit: count.unit,
    // Only when the package size is in the same unit the person counts (e.g. not mL for drops).
    packageSize: count.perPackage ?? undefined,
  }
}

/** Inventory unit for a presentation: what the person actually counts when taking it. */
export function catalogUnit(item: CatalogItem): UnitKind {
  return presentationCount(item).unit
}

const PRESETS: Record<string, string[]> = {
  '1x': ['08:00'],
  '2x': ['08:00', '20:00'],
  '3x': ['08:00', '14:00', '20:00'],
  '4x': ['06:00', '12:00', '18:00', '00:00'],
}

/** Accepts "1,5" or "1.5"; anything else is NaN (fails every check below). */
function num(v: string): number {
  return parseQty(v) ?? NaN
}

export function MedForm({ initial, barcode, catalogItem, catalogVersion, onSave }: {
  initial?: Medication
  barcode?: string
  catalogItem?: CatalogItem
  catalogVersion?: string
  onSave: (m: Medication) => void
}) {
  const s = useAppState()
  const defaultProfile = initial?.profileId ?? (s.activeProfileId === 'all' ? s.profiles[0].id : s.activeProfileId)
  const pre = catalogItem ? prefillFromCatalog(catalogItem) : null

  const [profileId, setProfileId] = useState(defaultProfile)
  const [name, setName] = useState(initial?.name ?? pre?.name ?? '')
  const [activeIngredient, setActiveIngredient] = useState(initial?.activeIngredient ?? pre?.activeIngredient ?? '')
  const [strength, setStrength] = useState(initial?.strength ?? pre?.strength ?? '')
  const [unit, setUnit] = useState<UnitKind>(initial?.unit ?? pre?.unit ?? 'comprimido')
  // From the catalogue: no dose or schedule is suggested — the person types what the prescription says.
  const [dose, setDose] = useState(initial ? String(initial.dosePerTake).replace('.', ',') : pre ? '' : '1')
  const [times, setTimes] = useState<string[]>(initial?.times ?? (pre ? [] : ['08:00']))
  const [everyDay, setEveryDay] = useState(!initial || initial.daysOfWeek.length === 0)
  const [startDate, setStartDate] = useState(initial?.startDate ?? dateKey(new Date()))
  const [temporary, setTemporary] = useState(!!initial?.endDate)
  const [endDate, setEndDate] = useState(initial?.endDate ?? '')
  const [days, setDays] = useState<number[]>(initial?.daysOfWeek.length ? initial.daysOfWeek : [1, 2, 3, 4, 5])
  const [stock, setStock] = useState(initial ? String(initial.stock).replace('.', ',') : '')
  const [packageSize, setPackageSize] = useState(initial?.packageSize ? String(initial.packageSize) : pre?.packageSize ? fmtNumber(pre.packageSize) : '')
  const [refillDays, setRefillDays] = useState(String(initial?.refillDays ?? 7))
  const [code, setCode] = useState(
    initial ? barcodesOf(initial).join(', ') : [...new Set([barcode, ...(catalogItem?.eans ?? [])].filter(Boolean))].join(', '),
  )
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [errors, setErrors] = useState<string[]>([])
  // Editing ingredient, strength or unit means it may no longer be the linked catalogue presentation.
  const losesCatalogLink =
    !!initial?.catalogo &&
    identityChanged(initial, { ...initial, activeIngredient: activeIngredient.trim() || undefined, strength: strength.trim() || undefined, unit })

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: string[] = []
    const doseN = num(dose)
    const stockN = num(stock)
    const refillN = num(refillDays)
    const uniqueTimes = [...new Set(times.filter(Boolean))].sort()
    if (!name.trim()) errs.push('Informe o nome do remédio.')
    if (!(doseN > 0 && doseN <= LIMITS.dose)) errs.push('Informe a quantidade por dose, como está na receita (número maior que 0, ex.: 1 ou 0,5).')
    if (uniqueTimes.length === 0) errs.push('Adicione pelo menos um horário, como está na receita.')
    if (!everyDay && days.length === 0) errs.push('Escolha pelo menos um dia da semana.')
    if (!(stockN >= 0 && stockN <= LIMITS.stock)) errs.push('Informe quanto você tem em casa (pode ser 0, até 100.000).')
    if (!(refillN >= 0 && refillN <= 365)) errs.push('Informe com quantos dias de antecedência avisar (0 a 365).')
    if (packageSize.trim() !== '' && !(num(packageSize) > 0 && num(packageSize) <= LIMITS.units)) errs.push('A quantidade por embalagem deve ser um número maior que 0.')
    if (temporary && !endDate) errs.push('Informe a data de término do tratamento, como está na receita.')
    if (temporary && endDate && startDate && endDate < startDate) errs.push('A data de término não pode ser antes do início.')
    const codes = [...new Set(code.split(/[\s,;]+/).map((c) => c.replace(/\D/g, '')).filter(Boolean))]
    setErrors(errs)
    if (errs.length) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    onSave({
      id: initial?.id ?? uid(),
      profileId,
      name: name.trim(),
      activeIngredient: activeIngredient.trim() || undefined,
      strength: strength.trim() || undefined,
      unit,
      dosePerTake: doseN,
      times: uniqueTimes,
      daysOfWeek: everyDay ? [] : [...days].sort(),
      startDate: startDate || undefined,
      endDate: temporary && endDate ? endDate : undefined,
      stock: stockN,
      packageSize: num(packageSize) > 0 ? num(packageSize) : undefined,
      refillDays: Math.round(refillN),
      barcode: codes[0],
      barcodes: codes.length ? codes : undefined,
      catalogo: initial ? (losesCatalogLink ? undefined : initial.catalogo) : (catalogItem
        ? { id: catalogItem.id, produto: catalogItem.produto, apresentacao: catalogItem.apresentacao.raw, laboratorio: catalogItem.laboratorio, versao: catalogVersion }
        : undefined),
      notes: notes.trim() || undefined,
      prices: initial?.prices ?? [],
      createdAt: initial?.createdAt ?? new Date().toISOString(),
    })
  }

  return (
    <form className="form" onSubmit={submit} noValidate>
      {errors.length > 0 && (
        <div className="form-errors" role="alert">
          {errors.map((e) => <div key={e}>{e}</div>)}
        </div>
      )}

      {s.profiles.length > 1 && (
        <label className="field">
          <span>Para quem</span>
          <select value={profileId} onChange={(e) => setProfileId(e.target.value)}>
            {s.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
      )}

      <label className="field">
        <span>Nome do remédio *</span>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Ex: Heparinox 40 mg" autoComplete="off" />
      </label>
      <div className="row2">
        <label className="field">
          <span>Princípio ativo</span>
          <input value={activeIngredient} onChange={(e) => setActiveIngredient(e.target.value)} placeholder="Ex: enoxaparina sódica" />
        </label>
        <label className="field">
          <span>Concentração</span>
          <input value={strength} onChange={(e) => setStrength(e.target.value)} placeholder="Ex: 40 mg/0,4 mL" />
        </label>
      </div>

      <fieldset className="group">
        <legend>Como tomar (conforme a receita)</legend>
        <div className="row2">
          <label className="field">
            <span>Quantidade por dose *</span>
            <input inputMode="decimal" value={dose} onChange={(e) => setDose(e.target.value)} />
          </label>
          <label className="field">
            <span>Unidade</span>
            <select value={unit} onChange={(e) => setUnit(e.target.value as UnitKind)}>
              {UNIT_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </label>
        </div>

        <div className="field">
          <span>Horários *</span>
          <div className="presets">
            {Object.entries(PRESETS).map(([k, v]) => (
              <button type="button" key={k} className={`chip${JSON.stringify(times) === JSON.stringify(v) ? ' on' : ''}`} onClick={() => setTimes(v)}>
                {k} ao dia
              </button>
            ))}
          </div>
          <div className="times">
            {times.length === 0 && <span className="muted small">Nenhum horário ainda.</span>}
            {times.map((t, i) => (
              <div key={i} className="time-item">
                <input type="time" value={t} onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Horário ${i + 1}`} />
                {(times.length > 1 || pre) && (
                  <button type="button" className="icon-btn small" onClick={() => setTimes(times.filter((_, j) => j !== i))} aria-label="Remover horário">×</button>
                )}
              </div>
            ))}
            <button type="button" className="chip" onClick={() => setTimes([...times, '12:00'])}>+ horário</button>
          </div>
        </div>

        <div className="field">
          <span>Dias</span>
          <div className="presets">
            <button type="button" className={`chip${everyDay ? ' on' : ''}`} onClick={() => setEveryDay(true)}>Todos os dias</button>
            <button type="button" className={`chip${!everyDay ? ' on' : ''}`} onClick={() => setEveryDay(false)}>Dias específicos</button>
          </div>
          {!everyDay && (
            <div className="weekdays">
              {WEEKDAYS.map((d, i) => (
                <button type="button" key={d} className={`wd${days.includes(i) ? ' on' : ''}`} aria-pressed={days.includes(i)}
                  onClick={() => setDays(days.includes(i) ? days.filter((x) => x !== i) : [...days, i])}>
                  {d}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="field">
          <span>Duração</span>
          <div className="presets">
            <button type="button" className={`chip${!temporary ? ' on' : ''}`} onClick={() => setTemporary(false)}>Uso contínuo</button>
            <button type="button" className={`chip${temporary ? ' on' : ''}`} onClick={() => setTemporary(true)}>Até uma data</button>
          </div>
          <div className="row2 mt">
            <label className="field">
              <span>Início</span>
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </label>
            {temporary && (
              <label className="field">
                <span>Último dia *</span>
                <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} />
              </label>
            )}
          </div>
        </div>
      </fieldset>

      <fieldset className="group">
        <legend>Estoque</legend>
        <div className="row2">
          <label className="field">
            <span>Tenho em casa *</span>
            <input inputMode="decimal" value={stock} onChange={(e) => setStock(e.target.value)} placeholder={`nº de ${unitName(unit)}`} />
          </label>
          <label className="field">
            <span>{unitName(unit)} por caixa</span>
            <input inputMode="numeric" value={packageSize} onChange={(e) => setPackageSize(e.target.value)} placeholder="Ex: 30" />
          </label>
        </div>
        <label className="field">
          <span>Avisar quantos dias antes de acabar</span>
          <input inputMode="numeric" value={refillDays} onChange={(e) => setRefillDays(e.target.value)} />
        </label>
      </fieldset>

      <details className="more" open={!!notes}>
        <summary>Mais detalhes</summary>
        <label className="field">
          <span>Códigos de barras</span>
          <input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Preenchido ao escanear" />
          <small className="muted tiny">Separe vários códigos com vírgula — caixas do mesmo remédio podem ter códigos diferentes.</small>
        </label>
        <label className="field">
          <span>Observações</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Ex: em jejum, aplicar no abdômen" />
        </label>
      </details>

      <SafetyNote />
      {losesCatalogLink && (
        <div className="notice" style={{ margin: '0 0 12px' }} role="status">
          Você mudou o princípio ativo, a concentração ou a unidade. O vínculo com a apresentação do catálogo oficial ({initial?.catalogo?.produto}) será removido ao salvar, para não comparar preços de outro produto. Você pode vincular de novo depois.
        </div>
      )}
      <button type="submit" className="btn block">{initial ? 'Salvar alterações' : 'Adicionar remédio'}</button>
    </form>
  )
}
