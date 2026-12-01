import json, datetime
from playwright.sync_api import sync_playwright
BASE='http://localhost:4173/'; S='./capturas/'
import os; os.makedirs(S, exist_ok=True)
errors=[]; results=[]
def ok(name, cond, extra=''):
    results.append((name, bool(cond), extra)); print(('PASS ' if cond else 'FAIL ')+name, extra)
def shot(pg,n): pg.screenshot(path=S+n+'.png', full_page=True)
def state(pg): return pg.evaluate("JSON.parse(localStorage.getItem('dosecerta:v1'))")
now=datetime.datetime.now(); today=now.strftime('%Y-%m-%d')
hh=(now+datetime.timedelta(minutes=5)).strftime('%H:%M')
past=(now-datetime.timedelta(days=2)).strftime('%Y-%m-%dT07:00:00')
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx=b.new_context(viewport={'width':390,'height':844}, device_scale_factor=2, locale='pt-BR', timezone_id='UTC', accept_downloads=True)
    pg=ctx.new_page()
    pg.on('console', lambda m: m.type=='error' and 'TUNNEL' not in m.text and 'ERR_' not in m.text and errors.append(m.text))
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('dialog', lambda d: d.accept())

    # 1. Fresh start → onboarding
    pg.goto(BASE); pg.wait_for_selector('.onboarding', timeout=15000)
    ok('fresh start shows guided onboarding', pg.locator('text=Copie a dose e os horários da receita').count()==1)
    shot(pg,'01-onboarding')

    # 2. V0.3 data (no deducted fields, no rev) upgrades without loss
    v03={"version":1,"profiles":[{"id":"p1","name":"Eu","color":"#00C896"}],"activeProfileId":"p1",
      "meds":[{"id":"m1","profileId":"p1","name":"Losartana 50 mg","unit":"comprimido","dosePerTake":1,"times":[hh],"daysOfWeek":[],"stock":10,"refillDays":7,"prices":[],"createdAt":past+'Z'},
              {"id":"m2","profileId":"p1","name":"Atrovex gotas","unit":"gota","dosePerTake":20,"times":["23:59"],"daysOfWeek":[],"stock":300,"refillDays":7,"prices":[],"createdAt":past+'Z',"catalogo":{"id":"525100402132417","produto":"ATROVEX","apresentacao":"x"}}],
      "logs":[],"settings":{"notify":False},"stockEvents":[]}
    pg.evaluate("d => { localStorage.clear(); localStorage.setItem('dosecerta:v1', JSON.stringify(d)) }", v03)
    pg.evaluate("() => new Promise(r => { const q = indexedDB.deleteDatabase('dosecerta-pessoal'); q.onsuccess = q.onerror = q.onblocked = () => r() })")
    pg.reload(); pg.wait_for_selector('.next-card', timeout=15000)
    ok('V0.3 data loads after upgrade', state(pg)['meds'][0]['name']=='Losartana 50 mg')
    ok('unregistered doses notice for past days', pg.locator('text=ficaram sem registro').count()==1 or pg.locator('text=ficou sem registro').count()==1)
    shot(pg,'02-inicio')

    # 3. Audit bug A through the real UI: take 1, change dose to 2, undo → 10
    pg.click('.next-card >> text=Tomei'); pg.wait_for_timeout(300)
    s1=state(pg)['meds'][0]['stock']
    pg.goto(BASE+'#/editar/m1'); pg.wait_for_selector('form')
    dose=pg.locator('label:has-text("por dose") input').first
    dose.fill('2'); pg.click('button[type=submit]'); pg.wait_for_timeout(300)
    pg.goto(BASE+'#/'); pg.wait_for_selector('.slot-undo'); pg.click('.slot-undo'); pg.wait_for_timeout(300)
    st=state(pg); m1=st['meds'][0]
    ok('undo after dose change restores exact stock (10 → 9 → 10)', s1==9 and m1['stock']==10, f"after take={s1} after undo={m1['stock']} dose={m1['dosePerTake']}")
    reasons=[e['reason'] for e in st['stockEvents'] if e['medId']=='m1']
    ok('ledger records dose and undo', reasons[:2]==['dose-desfeita','dose'], str(reasons))

    # 4. Medication page: ledger + discard + archive
    pg.goto(BASE+'#/remedio/m1'); pg.wait_for_selector('h1, .detail-head', timeout=10000)
    pg.click('text=Descartar unidades vencidas ou perdidas'); pg.fill('form.sheet input', '1'); pg.click('form.sheet button[type=submit]'); pg.wait_for_timeout(300)
    ok('discard expired units recorded', state(pg)['meds'][0]['stock']==9 and state(pg)['stockEvents'][0]['reason']=='vencido')
    shot(pg,'03-remedio-historico-estoque')

    # 5. Drops medication linked to a catalogue item described in mL → no purchase calculation
    pg.goto(BASE+'#/catalogo/525100402132417?med=m2'); pg.wait_for_selector('text=Preço máximo ao consumidor', timeout=30000); pg.wait_for_timeout(1200)
    body=pg.locator('main').inner_text()
    ok('drops vs mL package: purchase quantity not calculated', 'Quantidade para o tratamento não calculada' in body)
    shot(pg,'04-unidades-incompativeis')

    # 6. Unknown category (EPREX) and hospital-only → no prices, no pharmacy links
    for pid,label in [('514500611159410','desconhecido'),('509500617150418','hospitalar')]:
        pg.goto(BASE+f'#/catalogo/{pid}'); pg.wait_for_selector('text=Preço máximo ao consumidor', timeout=30000); pg.wait_for_timeout(1000)
        t=pg.locator('main').inner_text()
        ok(f'{label}: no retail prices and no pharmacy links', 'Pesquisar esta apresentação nos sites' not in t and ('não mostra preços' in t), '')
        if label=='desconhecido': shot(pg,'05-categoria-desconhecida')
    # OTC item: honest CEP message
    pg.goto(BASE+'#/catalogo/506420100043807'); pg.wait_for_selector('text=Preço máximo ao consumidor', timeout=30000); pg.wait_for_timeout(1000)
    t=pg.locator('main').inner_text()
    ok('OTC: CEP limitation stated, no fabricated price', 'não informam preço nem estoque por CEP' in t and 'Nenhum preço atual disponível' in t)
    shot(pg,'06-isento-sem-precos')

    # 7. History page
    pg.goto(BASE+'#/historico'); pg.wait_for_selector('text=Resumo dos últimos', timeout=10000)
    ok('history shows unregistered doses with neutral note', 'Sem registro' in pg.locator('main').inner_text() and 'não orienta compensar' in pg.locator('main').inner_text())
    shot(pg,'07-historico')

    # 8. Encrypted backup → verify → restore
    pg.goto(BASE+'#/dados'); pg.wait_for_selector('text=Backup protegido por senha')
    pg.fill('input[autocomplete=new-password] >> nth=0','senha-teste-123'); pg.fill('input[autocomplete=new-password] >> nth=1','senha-teste-123')
    with pg.expect_download(timeout=60000) as dl: pg.click('text=Criar backup')
    path=dl.value.path(); content=open(path).read()
    ok('backup file is encrypted (no medicine names)', 'Losartana' not in content and '"cifra": "AES-256-GCM"' in content)
    pg.wait_for_selector('text=Backup criado e verificado', timeout=30000)
    shot(pg,'08-dados-backup')
    pg.evaluate("() => { const d = JSON.parse(localStorage.getItem('dosecerta:v1')); }")
    pg.set_input_files('input[type=file]', path); pg.wait_for_selector('input[autocomplete=current-password]')
    pg.fill('input[autocomplete=current-password]','errada-123456'); pg.click('form >> text=Abrir'); pg.wait_for_selector('text=Senha incorreta', timeout=30000)
    ok('wrong password refused', True)
    pg.fill('input[autocomplete=current-password]','senha-teste-123'); pg.click('form >> text=Abrir'); pg.wait_for_selector('text=Backup verificado', timeout=30000)
    ok('backup verified with summary', '2 remédios' in pg.locator('main').inner_text())
    shot(pg,'09-dados-verificado')
    pg.click('.need-box button:has-text("Restaurar")'); pg.wait_for_selector('text=Backup restaurado', timeout=10000)
    pg.reload(); pg.wait_for_selector('text=Cópias de recuperação'); pg.wait_for_timeout(800)
    ok('restore kept the replaced data as a recovery copy', pg.locator('text=Dados antes de restaurar um backup').count()>=1)
    shot(pg,'10-dados-copias')

    # 9. Archive keeps history
    pg.goto(BASE+'#/remedio/m1'); pg.wait_for_timeout(500); pg.click('text=Encerrar tratamento'); pg.wait_for_timeout(300)
    pg.goto(BASE+'#/'); pg.wait_for_timeout(500)
    ok('archived treatment leaves Hoje, history kept', pg.locator('text=Tratamentos encerrados (1)').count()==1 and len([e for e in state(pg)['stockEvents'] if e['medId']=='m1'])>=3)
    shot(pg,'11-arquivado')

    # 10. Privacy policy
    pg.goto(BASE+'#/privacidade'); pg.wait_for_selector('text=O que fica guardado'); shot(pg,'12-privacidade')

    # 11. Delete all
    pg.goto(BASE+'#/dados'); pg.click('text=Apagar todos os dados…'); pg.fill('input[aria-label="Digite APAGAR para confirmar"]','APAGAR'); pg.click('text=Apagar tudo'); pg.wait_for_timeout(1500)
    keys=pg.evaluate("Object.keys(localStorage).filter(k=>k.startsWith('dosecerta'))")
    pg.reload(); pg.wait_for_timeout(1500)
    ok('delete-all removes local data', pg.locator('.onboarding').count()==1, str(keys))

    print('console errors:', errors)
    b.close()
print(f"\n{sum(r[1] for r in results)}/{len(results)} checks passed")
