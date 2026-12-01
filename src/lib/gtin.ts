/** GS1 check digit for GTIN-8/12/13/14 (EAN-13 on Brazilian medicine boxes). Same rule as pipeline/ofertas/regulatorio.py. */
export function gtinValid(code: string): boolean {
  if (!/^\d+$/.test(code) || ![8, 12, 13, 14].includes(code.length)) return false
  const d = [...code].map(Number)
  const body = d.slice(0, -1).reverse()
  const sum = body.reduce((n, x, i) => n + x * (i % 2 === 0 ? 3 : 1), 0)
  return (10 - (sum % 10)) % 10 === d[d.length - 1]
}
