import type { SearchRow } from './types'

/**
 * Search normal form: lower case, no accents, "40mg" → "40 mg", "0.4" → "0,4", single spaces.
 * Used for both the catalogue text and the query, so "enoxaparina sodica 40mg" finds
 * "ENOXAPARINA SÓDICA … 40 MG".
 */
export function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/(\d)\.(\d)/g, '$1,$2')
    .replace(/(\d)\s*(mg|mcg|ml|g|ui|%)\b/g, '$1 $2')
    .replace(/\s*\/\s*/g, '/')
    .replace(/[^\p{L}\p{N},/%+ ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** A barcode query: only digits (spaces/dashes allowed), 8–14 long. */
export function asBarcode(q: string): string | null {
  const d = q.replace(/[\s-]/g, '')
  return /^\d{8,14}$/.test(d) ? d : null
}

export interface IndexedRow {
  row: SearchRow
  hay: string
  name: string
  subst: string
}

export function indexRows(rows: SearchRow[]): IndexedRow[] {
  return rows.map((row) => {
    const name = normalize(row.produto ?? '')
    const subst = normalize(row.substancias ?? '')
    const hay = [name, subst, normalize(row.laboratorio ?? ''), normalize(row.apresentacao ?? ''), normalize(row.forma ?? ''), normalize(row.tipo ?? ''), row.eans.join(' ')].join(' | ')
    return { row, hay, name, subst }
  })
}

export interface ProductGroup {
  key: string
  produto: string
  laboratorio: string
  substancias: string
  tipo: string | null
  rows: SearchRow[]
  score: number
}

/**
 * Every query word must appear somewhere (name, active ingredient, manufacturer, presentation,
 * form, type or barcode). Results are grouped by product + manufacturer and ranked: exact name,
 * name prefix, active-ingredient prefix, then the rest; active registrations before inactive ones.
 */
export function search(index: IndexedRow[], query: string, limit = 30): ProductGroup[] {
  const code = asBarcode(query)
  const q = normalize(query)
  if (!q) return []
  const words = q.split(' ')
  const groups = new Map<string, ProductGroup>()

  for (const it of index) {
    let score: number
    if (code) {
      if (!it.row.eans.includes(code)) continue
      score = 1000
    } else {
      if (!words.every((w) => it.hay.includes(w))) continue
      score = 0
      if (it.name === q) score += 100
      else if (it.name.startsWith(q)) score += 60
      else if (it.name.startsWith(words[0])) score += 40
      if (it.subst.startsWith(words[0])) score += 30
      for (const w of words) if (it.name.includes(w)) score += 5
    }
    if (it.row.situacao && it.row.situacao.toLowerCase() === 'ativo') score += 3
    if (it.row.pmcMin != null) score += 1

    const key = `${it.row.produto}|${it.row.laboratorio}`
    const g = groups.get(key)
    if (g) {
      g.rows.push(it.row)
      g.score = Math.max(g.score, score)
    } else {
      groups.set(key, {
        key,
        produto: it.row.produto,
        laboratorio: it.row.laboratorio,
        substancias: it.row.substancias,
        tipo: it.row.tipo,
        rows: [it.row],
        score,
      })
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.score - a.score || a.produto.localeCompare(b.produto) || a.laboratorio.localeCompare(b.laboratorio))
    .slice(0, limit)
}

/** Turn the compact columnar file into objects. */
export function rowsFromFile(file: { cols: string[]; rows: unknown[][] }): SearchRow[] {
  const i = (name: string) => file.cols.indexOf(name)
  const c = {
    id: i('id'), produto: i('produto'), substancias: i('substancias'), laboratorio: i('laboratorio'),
    apresentacao: i('apresentacao'), dosagem: i('dosagem'), forma: i('forma'), tipo: i('tipo'), eans: i('eans'),
    unidade: i('unidade'), quantidade: i('quantidade'), pmcMin: i('pmc_min'), pmcMax: i('pmc_max'), hosp: i('hosp'),
    situacao: i('situacao'),
  }
  return file.rows.map((r) => ({
    id: String(r[c.id]),
    produto: (r[c.produto] as string) ?? '',
    substancias: (r[c.substancias] as string) ?? '',
    laboratorio: (r[c.laboratorio] as string) ?? '',
    apresentacao: (r[c.apresentacao] as string) ?? '',
    dosagem: (r[c.dosagem] as string) ?? null,
    forma: (r[c.forma] as string) ?? null,
    tipo: (r[c.tipo] as string) ?? null,
    eans: (r[c.eans] as string[]) ?? [],
    unidade: (r[c.unidade] as string) ?? null,
    quantidade: (r[c.quantidade] as number) ?? null,
    pmcMin: (r[c.pmcMin] as number) ?? null,
    pmcMax: (r[c.pmcMax] as number) ?? null,
    hosp: !!r[c.hosp],
    situacao: c.situacao >= 0 ? ((r[c.situacao] as string) ?? null) : null,
  }))
}
