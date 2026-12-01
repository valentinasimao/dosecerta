"""App Store screenshots (6.9" iPhone, 1320×2868) with FICTIONAL data. Run against `npx vite preview --port 4173`.
Final store screenshots should be taken from the native app on a device; these are drafts."""
import datetime, os
from playwright.sync_api import sync_playwright
OUT = 'loja/screenshots'; os.makedirs(OUT, exist_ok=True)
now = datetime.datetime.now()
past = (now - datetime.timedelta(days=6)).replace(hour=7, minute=0)
d = lambda k: (now - datetime.timedelta(days=k)).strftime('%Y-%m-%d')
meds = [
  {"id":"m1","profileId":"p1","name":"Losartana 50 mg","activeIngredient":"losartana potássica","strength":"50 mg","unit":"comprimido","dosePerTake":1,"times":["08:00","20:00"],"daysOfWeek":[],"stock":23,"packageSize":30,"refillDays":7,"prices":[{"id":"r1","store":"Farmácia do bairro","price":24.9,"units":30,"bought":True,"date":past.isoformat()+"Z"}],"createdAt":past.isoformat()+"Z"},
  {"id":"m2","profileId":"p1","name":"Vitamina D 2.000 UI","unit":"capsula","dosePerTake":1,"times":["12:30"],"daysOfWeek":[],"stock":5,"packageSize":30,"refillDays":7,"prices":[],"createdAt":past.isoformat()+"Z"},
  {"id":"m3","profileId":"p2","name":"Enoxaparina 40 mg","unit":"seringa","dosePerTake":1,"times":["21:00"],"daysOfWeek":[],"stock":8,"packageSize":10,"refillDays":5,"prices":[],"createdAt":past.isoformat()+"Z","endDate":(now+datetime.timedelta(days=20)).strftime('%Y-%m-%d')}]
logs, events = [], []
for k in range(6, -1, -1):
    for m in meds:
        for t in m['times']:
            h, mi = map(int, t.split(':'))
            when = (now - datetime.timedelta(days=k)).replace(hour=h, minute=mi)
            if when > now: continue
            lid = f"{m['id']}{d(k)}{t}"
            logs.append({"id":lid,"medId":m['id'],"date":d(k),"time":t,"status":"taken","at":(when+datetime.timedelta(minutes=4)).isoformat(),"dose":1,"deducted":1})
            events.append({"id":"e"+lid,"medId":m['id'],"at":(when+datetime.timedelta(minutes=4)).isoformat(),"delta":-1,"reason":"dose","stockAfter":m['stock'],"stockBefore":m['stock']+1,"doseLogId":lid})
events.sort(key=lambda e: e['at'], reverse=True)
data = {"version":1,"profiles":[{"id":"p1","name":"Ana","color":"#00C896"},{"id":"p2","name":"Mãe","color":"#F2A541"}],"activeProfileId":"p1","meds":meds,"logs":logs,"stockEvents":events,"settings":{"notify":False,"onboarded":True,"lastBackupAt":now.isoformat()}}
shots = [('01-inicio','#/'),('02-remedio','#/remedio/m1'),('03-historico','#/historico'),('04-alertas','#/alertas'),('05-catalogo','#/catalogo/506720020081807'),('06-dados','#/dados')]
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={'width':440,'height':956}, device_scale_factor=3, locale='pt-BR')
    pg.goto('http://localhost:4173/'); pg.evaluate("d=>localStorage.setItem('dosecerta:v1',JSON.stringify(d))", data); pg.reload(); pg.wait_for_timeout(800)
    for n, r in shots:
        pg.goto('http://localhost:4173/' + r); pg.wait_for_timeout(1800 if 'catalogo' in r else 700)
        pg.screenshot(path=f'{OUT}/{n}.png')
    b.close()
print('ok')
