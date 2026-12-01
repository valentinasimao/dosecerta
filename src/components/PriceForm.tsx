import { useState } from 'react'
import { fmtMoney, unitName, unitPrice } from '@/lib/calc'
import { addPrice } from '@/lib/store'
import type { Medication } from '@/lib/types'

const STORES = ['Drogasil', 'Droga Raia', 'Drogaria São Paulo', 'Pague Menos', 'Panvel', 'Farmácia Popular', 'Consulta Remédios']

/** Record what a medication cost — either a purchase (adds stock) or just a price seen somewhere. */
export function PriceForm({ med, bought: initialBought = true, onDone }: { med: Medication; bought?: boolean; onDone: () => void }) {
  const [bought, setBought] = useState(initialBought)
  const [store, setStore] = useState('')
  const [price, setPrice] = useState('')
  const [qty, setQty] = useState(med.packageSize ? String(med.packageSize) : '')
  const [error, setError] = useState('')

  const priceN = Number(price.replace(/\./g, '').replace(',', '.'))
  const qtyN = Number(qty.replace(',', '.'))
  const per = priceN > 0 && qtyN > 0 ? unitPrice({ price: priceN, units: qtyN }) : null

  function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!(qtyN > 0)) return setError(`Informe quantas ${unitName(med.unit)} vieram.`)
    if (!bought && !(priceN > 0)) return setError('Informe o preço.')
    if (bought && !(priceN >= 0)) return setError('Preço inválido.')
    addPrice(med.id, { store: store.trim() || 'Não informado', price: priceN || 0, units: qtyN, bought })
    onDone()
  }

  return (
    <form className="form sheet" onSubmit={submit} noValidate>
      <div className="presets">
        <button type="button" className={`chip${bought ? ' on' : ''}`} onClick={() => setBought(true)}>Comprei (soma ao estoque)</button>
        <button type="button" className={`chip${!bought ? ' on' : ''}`} onClick={() => setBought(false)}>Só vi o preço</button>
      </div>
      {error && <div className="form-errors" role="alert">{error}</div>}
      <label className="field">
        <span>Farmácia</span>
        <input list="stores" value={store} onChange={(e) => setStore(e.target.value)} placeholder="Ex: Drogasil" />
        <datalist id="stores">{STORES.map((x) => <option key={x} value={x} />)}</datalist>
      </label>
      <div className="row2">
        <label className="field">
          <span>Quantidade ({unitName(med.unit)})</span>
          <input inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} placeholder="Ex: 6" />
        </label>
        <label className="field">
          <span>Preço total (R$){bought ? '' : ' *'}</span>
          <input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Ex: 218,00" />
        </label>
      </div>
      {per !== null && (
        <p className="muted small">= {fmtMoney(per)} por {unitName(med.unit, 1)}</p>
      )}
      <div className="row2">
        <button type="button" className="btn outline" onClick={onDone}>Cancelar</button>
        <button type="submit" className="btn">{bought ? 'Registrar compra' : 'Salvar preço'}</button>
      </div>
    </form>
  )
}
