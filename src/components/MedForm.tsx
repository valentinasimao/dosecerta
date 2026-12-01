import { useState } from 'react'
import { SafetyNote } from './ui'
import { UNIT_OPTIONS, unitName, WEEKDAYS } from '@/lib/calc'
import { uid, useAppState } from '@/lib/store'
import type { Medication, UnitKind } from '@/lib/types'

const PRESETS: Record<string, string[]> = {
  '1x': ['08:00'],
  '2x': ['08:00', '20:00'],
  '3x': ['08:00', '14:00', '20:00'],
  '4x': ['06:00', '12:00', '18:00', '00:00'],
}

/** Accepts "1,5" or "1.5". */
function num(v: string): number {
  return Number(v.replace(',', '.'))
}

export function MedForm({ initial, barcode, onSave }: { initial?: Medication; barcode?: string; onSave: (m: Medication) => void }) {
  const s = useAppState()
  const defaultProfile = initial?.profileId ?? (s.activeProfileId === 'all' ? s.profiles[0].id : s.activeProfileId)

  const [profileId, setProfileId] = useState(defaultProfile)
  const [name, setName] = useState(initial?.name ?? '')
  const [activeIngredient, setActiveIngredient] = useState(initial?.activeIngredient ?? '')
  const [strength, setStrength] = useState(initial?.strength ?? '')
  const [unit, setUnit] = useState<UnitKind>(initial?.unit ?? 'comprimido')
  const [dose, setDose] = useState(String(initial?.dosePerTake ?? 1).replace('.', ','))
  const [times, setTimes] = useState<string[]>(initial?.times ?? ['08:00'])
  const [everyDay, setEveryDay] = useState(!initial || initial.daysOfWeek.length === 0)
  const [days, setDays] = useState<number[]>(initial?.daysOfWeek.length ? initial.daysOfWeek : [1, 2, 3, 4, 5])
  const [stock, setStock] = useState(initial ? String(initial.stock).replace('.', ',') : '')
  const [packageSize, setPackageSize] = useState(initial?.packageSize ? String(initial.packageSize) : '')
  const [refillDays, setRefillDays] = useState(String(initial?.refillDays ?? 7))
  const [code, setCode] = useState(initial?.barcode ?? barcode ?? '')
  const [notes, setNotes] = useState(initial?.notes ?? '')
  const [errors, setErrors] = useState<string[]>([])

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const errs: string[] = []
    const doseN = num(dose)
    const stockN = num(stock)
    const refillN = num(refillDays)
    const uniqueTimes = [...new Set(times.filter(Boolean))].sort()
    if (!name.trim()) errs.push('Informe o nome do remédio.')
    if (!(doseN > 0)) errs.push('Informe a quantidade por dose.')
    if (uniqueTimes.length === 0) errs.push('Adicione pelo menos um horário.')
    if (!everyDay && days.length === 0) errs.push('Escolha pelo menos um dia da semana.')
    if (stock.trim() === '' || !(stockN >= 0)) errs.push('Informe quanto você tem em casa (pode ser 0).')
    if (!(refillN >= 0)) errs.push('Informe com quantos dias de antecedência avisar.')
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
      stock: stockN,
      packageSize: num(packageSize) > 0 ? num(packageSize) : undefined,
      refillDays: Math.round(refillN),
      barcode: code.trim() || undefined,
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
            {times.map((t, i) => (
              <div key={i} className="time-item">
                <input type="time" value={t} onChange={(e) => setTimes(times.map((x, j) => (j === i ? e.target.value : x)))} aria-label={`Horário ${i + 1}`} />
                {times.length > 1 && (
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

      <details className="more" open={!!(code || notes)}>
        <summary>Mais detalhes</summary>
        <label className="field">
          <span>Código de barras</span>
          <input inputMode="numeric" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Preenchido ao escanear" />
        </label>
        <label className="field">
          <span>Observações</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Ex: em jejum, aplicar no abdômen" />
        </label>
      </details>

      <SafetyNote />
      <button type="submit" className="btn block">{initial ? 'Salvar alterações' : 'Adicionar remédio'}</button>
    </form>
  )
}
