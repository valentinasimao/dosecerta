import { describe, expect, it } from 'vitest'
import { shard } from './shard'
import { asBarcode, indexRows, normalize, rowsFromFile, search } from './search'
import { titleCase } from './catalog'
import { prefillFromCatalog } from '@/components/MedForm'
import type { CatalogItem } from './types'

describe('shard', () => {
  it('matches the Python pipeline (pipeline/catalogo/build.py → shard)', () => {
    expect(shard('')).toBe('23')
    expect(shard('7896676435610')).toBe('25')
    expect(shard('520500901178410')).toBe('87')
  })
})

// Real rows copied from the generated catalogue (CMED list of 09/10/2026), in the compact search format.
const file = {
  cols: ['id', 'produto', 'substancias', 'laboratorio', 'apresentacao', 'dosagem', 'forma', 'tipo', 'eans', 'unidade', 'quantidade', 'pmc_min', 'pmc_max', 'hosp', 'situacao'],
  rows: [
    ["506725100105507", "HEPARINOX", "ENOXAPARINA SÓDICA", "CRISTÁLIA PRODUTOS QUÍMICOS FARMACÊUTICOS LTDA.", "40 MG SOL INJ CT 6 SER PREENC VD TRANS GRAD X 0,4 ML + SIST SEGURANÇA", "40 MG", "solução injetável", "Biológico", ["7896676435610"], "seringa", 6.0, 491.15, 561.31, 0, "Ativo"],
    ["506720020081107", "HEPARINOX", "ENOXAPARINA SÓDICA", "CRISTÁLIA PRODUTOS QUÍMICOS FARMACÊUTICOS LTDA.", "40 MG SOL INJ CT 2 SER PREENC VD TRANS GRAD X 0,4 ML + SIST SEGURANÇA", "40 MG", "solução injetável", "Biológico", ["7896676430875"], "seringa", 2.0, 163.7, 187.09, 0, "Ativo"],
    ["576720030057617", "CLEXANE", "ENOXAPARINA SÓDICA", "SANOFI MEDLEY FARMACÊUTICA LTDA.", "40 MG SOL INJ CT 6 SER PRÉ - ENCHIDAS VD INC X 0,4 ML + SIST SEGURANÇA", "40 MG", "solução injetável", "Biológico", ["7891058004460"], "seringa", 6.0, 516.9, 590.74, 0, "Ativo"],
    ["508017401132117", "ACEBROFILINA", "ACEBROFILINA", "EUROFARMA LABORATORIOS S.A.", "5 MG/ML XPE CT FR VD AMB X 120 ML + COP", "5 MG/ML", "xarope", "Genérico", ["7891317002688"], "ml", 120.0, 30.12, 34.42, 0, "Ativo"],
    ["508018804117114", "ALPRAZOLAM", "ALPRAZOLAM", "EUROFARMA LABORATORIOS S.A.", "1,0 MG COM CT BL AL PLAS OPC X 30", "1,0 MG", "comprimido", "Genérico", ["7891317462031"], "comprimido", 30.0, 55.45, 63.36, 0, "Inativo"],
  ],
}
const rows = rowsFromFile(file)
const index = indexRows(rows)
const names = (q: string) => search(index, q).map((g) => g.produto)

describe('catalogue search', () => {
  it('normalizes accents, case, units and decimals', () => {
    expect(normalize('Enoxaparina Sódica 40mg')).toBe('enoxaparina sodica 40 mg')
    expect(normalize('0.4 ML')).toBe('0,4 ml')
  })
  it('finds by commercial name, partial name and without accents', () => {
    expect(names('heparinox')).toEqual(['HEPARINOX'])
    expect(names('hepari')).toEqual(['HEPARINOX'])
    expect(names('ENOXAPARINA SODICA')).toEqual(expect.arrayContaining(['HEPARINOX', 'CLEXANE']))
  })
  it('groups presentations of one product', () => {
    const g = search(index, 'heparinox')[0]
    expect(g.rows).toHaveLength(2)
  })
  it('finds by active ingredient + dose, manufacturer and form', () => {
    expect(names('enoxaparina 40mg')).toHaveLength(2)
    expect(names('sanofi')).toEqual(['CLEXANE'])
    expect(names('eurofarma xarope')).toEqual(['ACEBROFILINA'])
    expect(names('xarope')).toEqual(['ACEBROFILINA'])
  })
  it('finds by barcode, with or without spaces', () => {
    expect(asBarcode('789 1058 004460')).toBe('7891058004460')
    expect(names('7891058004460')).toEqual(['CLEXANE'])
    expect(names('7891058004461')).toEqual([])
  })
  it('requires every word to match', () => {
    expect(names('heparinox 80 mg')).toEqual([])
  })
  it('ranks exact name before ingredient matches', () => {
    expect(names('clexane enoxaparina')[0]).toBe('CLEXANE')
  })
})

describe('catalogue → medication form', () => {
  const item: CatalogItem = {
    id: '506725100105507',
    produto: 'HEPARINOX',
    substancias: ['ENOXAPARINA SÓDICA'],
    apresentacao: { raw: '40 MG SOL INJ CT 6 SER PREENC VD TRANS GRAD X 0,4 ML + SIST SEGURANÇA', dosagem: '40 MG', concentracao: '40 MG/0,4 ML', unidade: 'seringa', quantidade: 6 },
    eans: ['7896676435610'],
  }
  it('fills name, ingredient, strength, unit and package size — never dose or schedule', () => {
    const p = prefillFromCatalog(item)
    expect(p).toEqual({ name: 'Heparinox 40 mg', activeIngredient: 'enoxaparina sódica', strength: '40 mg/0,4 mL'.replace('mL', 'ml'), unit: 'seringa', packageSize: 6 })
    expect(Object.keys(p)).not.toContain('dosePerTake')
    expect(Object.keys(p)).not.toContain('times')
  })
  it('title-cases names', () => {
    expect(titleCase('ACETATO DE ABIRATERONA')).toBe('Acetato De Abiraterona')
  })
})
