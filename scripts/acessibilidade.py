"""axe-core WCAG 2 A/AA check on the main screens (needs `npm i` for axe-core and the preview server on :4173)."""
from playwright.sync_api import sync_playwright
axe = open('node_modules/axe-core/axe.min.js').read()
routes = ['#/', '#/remedio/m1', '#/historico', '#/alertas', '#/dados', '#/buscar?q=dipirona', '#/escanear', '#/novo', '#/privacidade', '#/catalogo/506720020081807', '#/perfis', '#/gastos']
seed = {"version":1,"profiles":[{"id":"p1","name":"Eu","color":"#00C896"}],"activeProfileId":"p1","meds":[{"id":"m1","profileId":"p1","name":"Losartana 50 mg","unit":"comprimido","dosePerTake":1,"times":["08:00","20:00"],"daysOfWeek":[],"stock":3,"refillDays":7,"prices":[],"createdAt":"2026-11-20T07:00:00Z"}],"logs":[],"settings":{"notify":False,"onboarded":True}}
found = {}
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={'width':390,'height':844}, locale='pt-BR')
    pg.goto('http://localhost:4173/'); pg.evaluate("d=>localStorage.setItem('dosecerta:v1',JSON.stringify(d))", seed)
    for r in routes:
        pg.goto('http://localhost:4173/' + r); pg.wait_for_timeout(1500); pg.evaluate(axe)
        for v in pg.evaluate("axe.run(document,{runOnly:['wcag2a','wcag2aa']}).then(r=>r.violations.map(v=>v.id))"):
            found.setdefault(v, []).append(r)
    b.close()
print('no WCAG 2 A/AA violations' if not found else found)
