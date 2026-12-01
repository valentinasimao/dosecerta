# Offline reliability (V0.5.4)

## Results

Automated browser walkthrough (`scripts/e2e_offline.py` in the delivery, Chrome at phone size, network switched off
after a first online visit): **14/14 checks passed** on 01/12/2026.

| Function, offline | Result |
|---|---|
| App starts | ✅ |
| Register a medication | ✅ |
| Catalogue search (by name) | ✅ (index kept in IndexedDB after the first search) |
| Barcode lookup with full details | ✅ after "Baixar catálogo completo" |
| Barcode lookup with only the automatic barcode index | ✅ identifies the presentation from the saved index; full details need the download |
| Record a dose, undo a dose | ✅ (stock 10 → 9 → 10) |
| Inventory adjustment | ✅ |
| Treatment editing (end date) | ✅ |
| Family profile management | ✅ |
| Expense history | ✅ |
| Encrypted backup export, and verification on import | ✅ (Web Crypto runs locally) |
| Local notifications | Not testable in a browser. In the native app they are local and need no network (TESTE_APARELHO N7). |

**Not tested on a phone.** Browser results suggest the native app behaves the same, because it uses the same code
and storage, but that still needs checking.

## Catalogue offline: what is stored where

| | Web (PWA) | Native app |
|---|---|---|
| Search index (≈0.9 MB compressed) | Downloaded once per catalogue version, kept in IndexedDB | Inside the app |
| Barcode index (100 files, ≈0.3 MB compressed) | **Saved automatically** in the background after the first catalogue use (skipped with "data saver" on) | Inside the app |
| Details of all 26,635 presentations (≈8.7 MB compressed, ≈36 MB stored) | **Optional:** Seus dados → "Baixar catálogo completo". Without it, details are saved for each presentation opened online. | Inside the app (adds about 43 MB to the app) |
| Updates | Only when the official list changes: files are stored under the catalogue version, already-saved files are skipped, and old versions are deleted | With each app update |

**Bundling vs downloading in the native app:**

- The whole catalogue is bundled (`cap sync` copies `dist/`, including `catalogo/`). That makes the app about 45 MB,
  but offline works from the first launch with no extra download.
- The catalogue is refreshed monthly. A native user gets updates through app updates, so a monthly native release (or
  an in-app catalogue download) will be needed after launch.
- **Decision (advisor, V0.5.1):** keep the whole catalogue bundled in the native app; offline identification is a
  core feature.
- The service worker isn't registered inside the native app; it isn't needed and isn't supported in iOS app web views.
