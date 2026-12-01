import json, datetime
from playwright.sync_api import sync_playwright
BASE='http://localhost:4173/'; S='./capturas/'
import os; os.makedirs(S, exist_ok=True)
results=[]; errors=[]
def ok(name, cond, extra=''):
    results.append((name,bool(cond))); print(('PASS ' if cond else 'FAIL ')+name, extra)
def wait_ean(pg, timeout=60):
    import time
    end=time.time()+timeout
    while time.time()<end:
        if pg.evaluate("(JSON.parse(localStorage.getItem('dosecerta:catalogo-offline')||'{}').ean===true)"): return True
        pg.wait_for_timeout(500)
    raise AssertionError('barcode index not saved')
def st(pg): return pg.evaluate("JSON.parse(localStorage.getItem('dosecerta:v1'))")
seed={"version":1,"profiles":[{"id":"p1","name":"Eu","color":"#00C896"}],"activeProfileId":"p1",
 "meds":[{"id":"m1","profileId":"p1","name":"Losartana 50 mg","unit":"comprimido","dosePerTake":1,"times":["23:58"],"daysOfWeek":[],"stock":10,"refillDays":7,"prices":[{"id":"r1","store":"Farmácia","price":25.9,"units":30,"bought":True,"date":"2026-11-20T10:00:00Z"}],"createdAt":"2026-11-25T07:00:00Z"}],
 "logs":[],"settings":{"notify":False,"onboarded":True}}
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])

    # ── A. Full offline preparation: index + barcodes + full catalogue downloaded while online
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='pt-BR', timezone_id='UTC', accept_downloads=True)
    pg=ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e))); pg.on('dialog', lambda d: d.accept())
    pg.goto(BASE); pg.evaluate("d=>localStorage.setItem('dosecerta:v1',JSON.stringify(d))", seed); pg.reload()
    pg.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    pg.goto(BASE+'#/buscar?q=enoxaparina'); pg.wait_for_selector('.cat-group', timeout=60000)
    wait_ean(pg)
    ok('barcode index pre-saved automatically after first search', True)
    pg.goto(BASE+'#/dados'); pg.click('text=Baixar catálogo completo'); pg.wait_for_selector('text=Catálogo completo salvo', timeout=120000)
    ok('full catalogue saved for offline use', True)
    pg.screenshot(path=S+'01-dados-catalogo-offline.png', full_page=True)
    # second click path: status shows saved, no button (no repeated download)
    ok('no repeated download offered once saved', pg.locator('text=Baixar catálogo completo').count()==0)
    # visit a few screens online once so their code is cached
    for r in ['#/','#/historico','#/gastos','#/perfis','#/alertas','#/novo','#/escanear']:
        pg.goto(BASE+r); pg.wait_for_timeout(300)

    pg.goto(BASE+'#/'); pg.wait_for_timeout(300)
    ctx.set_offline(True)
    pg.reload(); pg.wait_for_selector('.next-card', timeout=20000)
    ok('offline: app starts', 'Losartana' in pg.locator('main').inner_text())
    # record + undo
    pg.click('.next-card >> text=Tomei'); pg.wait_for_timeout(300); a=st(pg)['meds'][0]['stock']
    pg.click('.slot-undo'); pg.wait_for_timeout(300); bb=st(pg)['meds'][0]['stock']
    ok('offline: record and undo a dose', a==9 and bb==10, f'{a}->{bb}')
    # inventory adjust
    pg.goto(BASE+'#/remedio/m1'); pg.click('text=Ajustar estoque'); pg.fill('form.sheet input','14'); pg.click('form.sheet button[type=submit]'); pg.wait_for_timeout(300)
    ok('offline: inventory adjustment', st(pg)['meds'][0]['stock']==14)
    # edit treatment
    pg.goto(BASE+'#/editar/m1'); pg.wait_for_selector('form'); pg.click('text=Até uma data'); pg.wait_for_timeout(200)
    end=(datetime.date.today()+datetime.timedelta(days=10)).isoformat()
    pg.locator('label:has-text("Último dia") input').fill(end); pg.click('button[type=submit]'); pg.wait_for_timeout(300)
    ok('offline: edit treatment (end date)', st(pg)['meds'][0].get('endDate')==end)
    # register a medication manually
    pg.goto(BASE+'#/novo'); pg.wait_for_selector('form')
    pg.locator('label:has-text("Nome do remédio") input').fill('Vitamina D (teste)')
    pg.locator('label:has-text("Quantidade por dose") input').fill('1')
    pg.locator('label:has-text("Tenho em casa") input').fill('20')
    pg.click('button[type=submit]'); pg.wait_for_timeout(400)
    ok('offline: register a medication', any(m['name']=='Vitamina D (teste)' for m in st(pg)['meds']))
    # family profile
    pg.goto(BASE+'#/perfis'); pg.fill('input[aria-label="Nome do novo perfil"]','Mãe (teste)'); pg.press('input[aria-label="Nome do novo perfil"]','Enter'); pg.wait_for_timeout(300)
    ok('offline: add family profile', any(x['name']=='Mãe (teste)' for x in st(pg)['profiles']))
    pg.evaluate("()=>{}")
    # catalogue search
    pg.goto(BASE+'#/buscar?q=losartana'); pg.wait_for_selector('.cat-group', timeout=20000)
    ok('offline: catalogue search', pg.locator('.cat-group').count()>0)
    # barcode lookup with full details
    pg.goto(BASE+'#/escanear?codigo=7896676433548'); pg.wait_for_timeout(2500)
    t=pg.locator('main').inner_text()
    ok('offline: barcode lookup with full details', 'Encontramos no catálogo oficial' in t or 'HEPARINOX' in t.upper(), t[:80].replace('\n',' '))
    pg.screenshot(path=S+'02-offline-escanear.png', full_page=True)
    # expense history
    pg.goto(BASE+'#/gastos'); pg.wait_for_timeout(500)
    ok('offline: expense history', 'R$' in pg.locator('main').inner_text())
    # encrypted backup export + verify import
    pg.goto(BASE+'#/dados'); pg.wait_for_selector('text=Backup protegido por senha')
    pg.fill('input[autocomplete=new-password] >> nth=0','senha-offline-1'); pg.fill('input[autocomplete=new-password] >> nth=1','senha-offline-1')
    with pg.expect_download(timeout=60000) as dl: pg.click('text=Criar backup')
    path=dl.value.path()
    pg.set_input_files('input[type=file]', path); pg.fill('input[autocomplete=current-password]','senha-offline-1'); pg.click('form >> text=Abrir')
    pg.wait_for_selector('text=Backup verificado', timeout=30000)
    ok('offline: encrypted backup export and import verification', True)
    ctx.close()

    # ── B. Partial: only the automatic barcode index (no full download) → scanner identifies from saved index
    ctx=b.new_context(viewport={'width':390,'height':844}, locale='pt-BR')
    pg=ctx.new_page(); pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.goto(BASE); pg.evaluate("d=>localStorage.setItem('dosecerta:v1',JSON.stringify(d))", seed); pg.reload()
    pg.evaluate("navigator.serviceWorker.ready.then(()=>true)")
    pg.goto(BASE+'#/buscar?q=dipirona'); pg.wait_for_selector('.cat-group', timeout=60000)
    wait_ean(pg)
    pg.goto(BASE+'#/escanear'); pg.wait_for_timeout(500)
    ctx.set_offline(True)
    pg.goto(BASE+'#/escanear?codigo=7896676433548'); pg.wait_for_timeout(2500)
    t=pg.locator('main').inner_text()
    ok('offline (barcodes only): code identified from the saved index', 'Encontrado no catálogo salvo neste aparelho' in t, t[:120].replace('\n',' '))
    pg.screenshot(path=S+'03-offline-parcial.png', full_page=True)
    ctx.close()
    print('page errors:', errors)
    b.close()
print(f"\n{sum(r[1] for r in results)}/{len(results)} offline checks passed")
