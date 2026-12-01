# Privacy and data protection (V0.4)

> Technical documentation, not legal advice. The LGPD analysis needs review by a Brazilian data-protection lawyer
> before any public launch. The in-app policy (`#/privacidade`) is a plain-Portuguese draft and says so.

## 1. Data inventory: what is stored, where, why and for how long

Everything below is stored **only on the person's device**. DoseCerta has no accounts, no personal-data server, no
analytics, no advertising SDKs and no crash reporting.

| Data | Sensitive (LGPD art. 5, II)? | Where | Purpose | Retention |
|---|---|---|---|---|
| Profiles: nickname and colour | Personal | IndexedDB `dosecerta-pessoal/estado` + localStorage mirror `dosecerta:v1` | Separate family members' medicines | Until deleted |
| Medications: name, ingredient, strength, unit, dose, times, days, start/end dates, notes, barcodes, catalogue link | **Health** | same | Reminders, stock forecast | Until the medication or all data is deleted |
| Dose log (taken/skipped, prescribed qty, qty deducted) | **Health** | same | History, adherence, stock | 2 years (older entries pruned on the next dose) |
| Stock ledger | **Health** (reveals use) | same | Explains every stock change | Last 20,000 entries |
| Purchases and price records, price reports | Health-related, financial | same | Spending, own price history | Until deleted |
| Settings: CEP (5 digits only), ICMS rate, notification/calendar privacy, backup dates, onboarding flag | Personal (coarse location) | same | Regional prices, preferences, reminders | Until deleted |
| Recovery copies | Same as above | IndexedDB `dosecerta-pessoal/copias`, localStorage `dosecerta:v1:(recuperacao\|antes-importar\|antes-recuperar):<ts>` | Never lose data on conflict, corruption or restore | **Until the person deletes them** (no automatic expiry, by design) |
| Catalogue cache | Public, but the shards fetched hint at what was looked up | IndexedDB `dosecerta/kv`, Cache Storage `dosecerta-v2` | Offline search | Replaced on catalogue updates; removed by "Apagar todos os dados" (Cache Storage only by the browser) |
| `dosecerta:notified` (sent-notification keys) | Health (med ids + times) | localStorage | Avoid duplicate notifications | Today only |

**Not collected:** CPF, full name, address, phone, e-mail, prescription images, diagnosis, health insurance, precise
location, device identifiers.

## 2. Exposure review

| Channel | What could leak | Mitigation in V0.4 | Residual risk |
|---|---|---|---|
| Device at rest | Anyone who unlocks the phone, or has access to the browser profile, can read the data | OS screen lock; data not in shared storage | **No app-level encryption in the web version.** Native: see SEGURANCA.md |
| Browser eviction (iOS Safari ~7 days for non-installed sites) | Data loss | IndexedDB + mirror, `navigator.storage.persist()`, install prompt, **backup reminder every 30 days** | Loss if no backup |
| Backups | A readable JSON file with health data | **Password-encrypted by default** (AES-256-GCM, PBKDF2-SHA-256 600k). The plain export is behind a warning. | Weak passwords; a lost password means a lost backup |
| Calendar (.ics) | Event titles with medicine names synced to Google or iCloud | "Sem nomes" option gives generic titles. Download is manual. | Default still shows names (the person chooses). The private option is explained in Seus dados. |
| Notifications | Medicine names on the lock screen | **Private by default** since V0.4 ("Hora do remédio") | Opt-in to names |
| External links (pharmacy searches) | The pharmacy site sees the searched barcode or name (the referrer is suppressed) | `rel="noopener noreferrer"`. Only the barcode or the product name and strength is sent, never the prescribed dose or anything about the person. | Pharmacy's own tracking once opened |
| Catalogue fetches | The host can see which shard was requested (barcode lookup) | Shards hold ~1% of the catalogue each; the full search index is one file for everyone | The host can infer "one of ~270 presentations" |
| Price feeds | none (static public files) | Feeds are built server-side; no per-user request | — |
| Service worker caches | Public files only | — | — |
| Screenshots in the app switcher | The current screen | Not mitigated on the web; native can blur | Low |

## 3. LGPD notes (to confirm with a lawyer)

- Under the current architecture the processing is done **by the person, on their device**. DoseCerta (the project)
  does not receive personal data. Whether DoseCerta is a controller of data it never receives is a question for
  counsel. The design aims to keep the answer "no" until sync exists.
- Before **any** cloud sync or account system (V0.6+):
  - a legal basis for health data (art. 11, likely specific consent, I or II-f);
  - a DPIA/RIPD;
  - an encryption design;
  - a DPO/encarregado contact;
  - processor contracts (Supabase);
  - an international-transfer assessment (Supabase regions).
- Art. 11 §4 forbids sharing health data for economic advantage (with listed exceptions). This rules out selling,
  and affiliate tracking that carries health data. The design keeps affiliate links off and never includes
  personal data in any outbound link.
- Children's data (art. 14): family profiles may include children. Profiles hold only a nickname, but a lawyer
  should review this.

## 4. Deletion

"Seus dados → Apagar todos os dados" (typed confirmation `APAGAR`) removes:

- every `dosecerta*` localStorage key;
- the `dosecerta-pessoal` IndexedDB (data and recovery copies);
- the `dosecerta` catalogue cache.

Files the person downloaded (backups, .ics) and calendar events they imported are outside the app's reach. The screen
says so.
