import { describe, expect, it } from 'vitest'
import fixtures from './__fixtures__/apresentacoes.json'
import type { CatalogItem } from './catalog/types'
import { checkUnits, presentationCount } from './units'
import { unitName } from './calc'
import { prefillFromCatalog } from '@/components/MedForm'

/** Real presentations from the CMED list of 09/10/2026 (src/lib/__fixtures__/apresentacoes.json). */
const P = fixtures as unknown as Record<string, CatalogItem>

describe('what a package holds, in the unit a person counts', () => {
  it.each([
    ['heparinox', 'seringa', 10],
    ['comp30', 'comprimido', 30],
    ['xarope', 'ml', 120],
    ['gotas_ml', 'ml', 20], // oral solution with dropper: described in mL
    ['aer_120', 'dose', 120],
  ])('%s → %s × %s', (k, unit, n) => {
    expect(presentationCount(P[k])).toMatchObject({ unit, perPackage: n })
  })

  it.each([
    ['sol_got', 'gota'], // drops: package in mL, drops/mL not given → never converted
    ['aer_vol', 'dose'], // inhaler described as "X 10 ML": doses unknown (was read as 1)
    ['ades', 'adesivo'], // "CT 10 ENV … X 6": ambiguous
    ['can_car', 'caneta'], // carpule + applicator pen: pens per package not stated
  ])('%s → %s with unknown package size', (k, unit) => {
    const c = presentationCount(P[k])
    expect(c.unit).toBe(unit)
    expect(c.perPackage).toBeNull()
    expect(c.why).toBeTruthy()
  })

  it('a prefilled syringe that comes with an applicator is still counted in syringes', () => {
    expect(presentationCount(P.ser_can)).toMatchObject({ unit: 'seringa', perPackage: 1 })
  })
})

describe('purchase quantities only with matching, verified units', () => {
  it('same unit and known size → ok', () => {
    expect(checkUnits({ unit: 'seringa' }, P.heparinox, unitName)).toEqual({ ok: true, perPackage: 10, unit: 'seringa' })
  })
  it('mL medication vs a presentation counted in syringes → refused', () => {
    const r = checkUnits({ unit: 'ml' }, P.heparinox, unitName)
    expect(r.ok).toBe(false)
  })
  it('drops vs a bottle described in mL → refused (no assumed drops per mL)', () => {
    expect(checkUnits({ unit: 'gota' }, P.gotas_ml, unitName).ok).toBe(false)
    expect(checkUnits({ unit: 'gota' }, P.sol_got, unitName).ok).toBe(false)
  })
  it('bottles vs mL are not interchangeable', () => {
    expect(checkUnits({ unit: 'frasco' }, P.xarope, unitName).ok).toBe(false)
    expect(checkUnits({ unit: 'ml' }, P.xarope, unitName)).toMatchObject({ ok: true, perPackage: 120 })
  })
  it('same unit but unknown size → refused', () => {
    expect(checkUnits({ unit: 'dose' }, P.aer_vol, unitName).ok).toBe(false)
  })
})

describe('prefill from the catalogue', () => {
  it('never pre-fills a package size in a different unit (drops)', () => {
    expect(prefillFromCatalog(P.sol_got)).toMatchObject({ unit: 'gota', packageSize: undefined })
  })
  it('inhaler with stated actuations → doses × 120', () => {
    expect(prefillFromCatalog(P.aer_120)).toMatchObject({ unit: 'dose', packageSize: 120 })
  })
})
