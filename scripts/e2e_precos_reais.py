"""Browser check of the real-price features (02/12/2026), against `vite preview` on :4173.

  - "Buscar ofertas" on a low-stock medicine (home) → catalogue search by its barcode
  - monthly estimate in Gastos and on the medicine page (from recorded purchases only)
  - comparison screen with no source configured: no price, no saving line, no history (nothing invented)
  - axe-core WCAG 2 A/AA on those screens with this data

Data is SYNTHETIC test input in localStorage; the barcode is a real catalogue barcode so the search works.
"""
import json, sys, datetime
from playwright.sync_api import sync_playwright

EAN = '7899620915688'          # real catalogue barcode (one presentation, non-prescription)
CAT_ID = '517625040032607'
today = datetime.date.today().isoformat()
state = {"version": 1, "profiles": [{"id": "p1", "name": "Eu", "color": "#00C896"}], "activeProfileId": "p1",
         "meds": [
             {"id": "m1", "profileId": "p1", "name": "Remédio com compra", "unit": "comprimido", "dosePerTake": 1, "times": ["08:00", "20:00"],
              "daysOfWeek": [], "stock": 2, "refillDays": 7, "barcodes": [EAN], "createdAt": "2026-01-01T00:00:00Z",
              "prices": [{"id": "p1", "date": "2026-11-20", "store": "Farmácia Teste", "price": 30, "units": 30, "bought": True}]},
             {"id": "m2", "profileId": "p1", "name": "Remédio sem compra", "unit": "comprimido", "dosePerTake": 1, "times": ["09:00"],
              "daysOfWeek": [], "stock": 40, "refillDays": 7, "createdAt": "2026-01-01T00:00:00Z", "prices": []}],
         "logs": [], "settings": {"notify": False, "onboarded": True, "lastBackupAt": today + "T00:00:00Z"}}
ok, total = 0, 0
def check(cond, label, extra=''):
    global ok, total
    total += 1; ok += bool(cond); print(('ok   ' if cond else 'FAIL ') + label + (f' — {extra}' if extra and not cond else ''))

with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(timezone_id='America/Sao_Paulo').new_page()
    axe = open('node_modules/axe-core/axe.min.js').read()
    def a11y(name):
        pg.wait_for_timeout(800)  # let entry transitions finish (axe reads computed colours)
        pg.evaluate(axe)
        v = pg.evaluate("async()=> (await axe.run(document,{runOnly:['wcag2a','wcag2aa']})).violations.flatMap(x=>x.nodes.map(n=>x.id+': '+n.html.slice(0,110)+' | '+n.any.map(a=>a.message).join(' ')))")
        check(not v, f'axe {name}', '; '.join(v))
    pg.goto('http://localhost:4173/')
    pg.evaluate("s => localStorage.setItem('dosecerta:v1', s)", json.dumps(state))
    pg.reload(); pg.wait_for_timeout(1500)

    links = pg.get_by_role('link', name='Buscar ofertas')
    check(links.count() == 1, 'home: "Buscar ofertas" only on the low-stock medicine', f'count={links.count()}')
    href = links.first.get_attribute('href') or ''
    check(EAN in href, 'home: link searches by the medicine barcode', href)
    a11y('home')
    links.first.click(); pg.wait_for_timeout(2500)
    check(pg.locator(f'a[href*="{CAT_ID}"]').count() >= 1 or pg.get_by_text(EAN).count() >= 1 or pg.locator('.cat-rows a, .cat-group').count() >= 1,
          'search by barcode shows the catalogue presentation')

    pg.goto('http://localhost:4173/#/gastos'); pg.wait_for_timeout(1500)
    body = pg.locator('main').inner_text()
    check('Próximos 30 dias' in body, 'gastos: estimate card shown')
    check('pelo menos R$ 60,00' in body.replace('\xa0', ' '), 'gastos: total from recorded purchase (60 units × R$ 1,00), marked "pelo menos"', body[:400])
    check('sem preço registrado' in body, 'gastos: medicine without purchase is not priced')
    check('último preço pago' in body, 'gastos: basis explained')
    a11y('gastos')

    pg.goto('http://localhost:4173/#/remedio/m1'); pg.wait_for_timeout(1200)
    t = pg.locator('main').inner_text().replace('\xa0', ' ')
    check('Custo estimado em 30 dias: R$ 60,00' in t, 'medicine page: monthly cost', t[:300])
    check(pg.get_by_role('link', name='Buscar ofertas').count() == 1, 'medicine page: Buscar ofertas button')
    a11y('remedio')
    pg.goto('http://localhost:4173/#/remedio/m2'); pg.wait_for_timeout(1000)
    check('Registre uma compra para ver o custo estimado' in pg.locator('main').inner_text(), 'medicine without purchase: asks to record one')

    pg.goto(f'http://localhost:4173/#/catalogo/{CAT_ID}'); pg.wait_for_timeout(3000)
    t = pg.locator('main').inner_text()
    check('Economia potencial' not in t, 'comparison: no saving line without real prices')
    check('Histórico de preços' not in t, 'comparison: no history section without real data')
    check('Nenhum preço atual' in t and 'Não mostramos preços estimados' in t, 'comparison: says there is no current price (nothing invented)', t[:500])
    a11y('catalogo')
    b.close()
print(f'{ok}/{total} checks passed'); sys.exit(0 if ok == total else 1)
