"""MEDIUM-02 UI check: undoing a pre-V0.4 taken dose leaves stock unchanged and shows the notice."""
import json, sys, datetime
from playwright.sync_api import sync_playwright
today = datetime.datetime.utcnow().strftime('%Y-%m-%d')
state = {"version": 1, "profiles": [{"id": "p1", "name": "Eu", "color": "#00C896"}], "activeProfileId": "p1",
         "meds": [{"id": "m1", "profileId": "p1", "name": "Losartana 50 mg", "unit": "comprimido", "dosePerTake": 2, "times": ["08:00"],
                   "daysOfWeek": [], "stock": 0, "refillDays": 7, "prices": [], "createdAt": "2026-01-01T00:00:00Z"}],
         "logs": [{"id": "l1", "medId": "m1", "date": today, "time": "08:00", "status": "taken", "at": today + "T08:01:00Z"}],
         "settings": {"notify": False, "onboarded": True, "lastBackupAt": today + "T00:00:00Z"}}
ok = 0
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(timezone_id='UTC').new_page()
    pg.goto('http://localhost:4173/')
    pg.evaluate("s => { localStorage.setItem('dosecerta:v1', s); }", json.dumps(state))
    pg.reload(); pg.wait_for_timeout(1500)
    pg.get_by_label('Desfazer Losartana 50 mg 08:00').click(); pg.wait_for_timeout(500)
    txt = pg.locator('.notice[role=status]').first.inner_text()
    if 'estoque não foi alterado' in txt: ok += 1; print('ok  notice shown')
    else: print('FAIL notice:', txt)
    st = json.loads(pg.evaluate("localStorage.getItem('dosecerta:v1')"))
    if st['meds'][0]['stock'] == 0: ok += 1; print('ok  stock unchanged (0)')
    else: print('FAIL stock', st['meds'][0]['stock'])
    ev = st.get('stockEvents', [{}])[0]
    if ev.get('reason') == 'dose-desfeita' and ev.get('delta') == 0 and ev.get('legado'): ok += 1; print('ok  ledger entry delta 0, legado')
    else: print('FAIL ledger', ev)
    pg.get_by_role('button', name='Entendi').click(); pg.wait_for_timeout(200)
    if pg.locator('.notice[role=status]', has_text='estoque não foi alterado').count() == 0: ok += 1; print('ok  notice dismissable')
    b.close()
print(f'{ok}/4 checks passed'); sys.exit(0 if ok == 4 else 1)
