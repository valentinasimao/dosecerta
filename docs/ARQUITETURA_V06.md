# V0.6: optional accounts and cloud sync. Design only, NOT activated

**Status:** architecture proposal. No production database, no accounts, no real patient data. The SQL in
`supabase/migrations/0002_sync_cifrado.draft.sql` is a draft and must not be applied to a production project.

## 1. Requirements

From the advisor:

- **Optional accounts:** the app keeps working fully without one.
- **Sign-in:** e-mail now; Sign in with Apple later.
- **Secure account recovery.**
- **Isolation:** user-specific Row Level Security (RLS); public and private data separated.
- **Sharing:** family and caregiver permissions, plus consent management.
- **Sync behaviour:**
  - offline-first sync with conflict resolution;
  - no duplicate transactions;
  - stable record ids.
- **User control:** account deletion, data export, secure backup and recovery.
- **No private health data sent to affiliate networks.**

## 2. The key decision: can the server read the data?

| | **A. Server-readable** (classic RLS) | **B. End-to-end encrypted (E2EE)**: recommended |
|---|---|---|
| What the server stores | Tables of medicines, doses, etc. in plain form, protected by RLS | Encrypted records (opaque blobs) + minimal metadata (ids, owner, timestamps, record type) |
| Breach, misconfigured RLS, insider at the provider | Health data exposed | Ciphertext only |
| LGPD position | DoseCerta is clearly a controller of sensitive health data (art. 11) on its servers | Still processing (metadata, accounts), but health content is unreadable to the operator: a much smaller exposure. **Needs a legal opinion.** |
| Server-side features (search, reminders by push, analytics) | Possible | Not possible on health content (by design) |
| Caregiver sharing | RLS policies | Key sharing between users (more complex) |
| Account recovery | Password reset by e-mail | Password reset gives back the **account**, not the **data**. Data recovery needs a recovery code or a device that still has the key. |
| Conflict resolution | Server or client | Client only (the server can't read records) |
| Effort | Lower | Higher (crypto, key management, recovery UX) |

**Recommendation: B (E2EE) for health records**, with RLS as a second layer. This keeps the local-first privacy
promise ("seus dados ficam com você") true even with sync. It is consistent with what users were told in V0.4–V0.5,
and it limits harm from any server mistake.

## 3. Proposed architecture (B)

```
Phone (local-first, unchanged)                Supabase (São Paulo, sa-east-1)
──────────────────────────────                ─────────────────────────────────
IndexedDB (sealed by device key, V0.5)        auth.users            (e-mail / Apple)
  │                                           app.household         (one per family)
  │  sync engine (outbox / inbox)             app.membership        (user ↔ household, role)
  ├─► encrypt each record with the ──────►    app.key_grant         (household key wrapped
  │   HOUSEHOLD KEY (AES-256-GCM)                                     per member's public key)
  │                                           app.record            (id, household, kind,
  │◄─ decrypt, merge (per record) ◄──────                             ciphertext, hlc, deleted)
  │                                           app.consent           (versioned consents)
  │                                           ─── separate project / schema ───
  └─ public catalogue + offers: static files   (catalogue and offers stay static on Pages;
     (unchanged, no account, no user data)      no user data ever goes there)
```

### Keys

- **Household key (HK):** 256-bit random, created on the first device. It encrypts every synced record of that family.
- **Member key pair:** X25519, generated per user and device-protected. HK is wrapped for each member, so the server
  stores only *wrapped* keys (`key_grant`).
- **Recovery code:** 24 words or 32 characters, shown **once** at account creation, which wraps HK.
  - Lose every device *and* the recovery code → the synced data is unrecoverable, like losing a backup password.
  - The app must say this plainly and offer to print or save the code.
- **Password reset by e-mail** restores access to the account. The data then needs the recovery code or another
  signed-in device.
- Rotating HK (e.g. when a caregiver is removed) means re-encrypting records under a new key version. `key_version`
  is stored on each record.

### Records and sync

The current local model already maps well. V0.4 added stable ids and an append-only stock ledger.

| Local | Synced record kind | Merge rule |
|---|---|---|
| Profile, Medication, settings | `perfil`, `medicamento`, `config` | Per-record last-writer-wins by **hybrid logical clock** (HLC) + device id; field-level merge later if needed |
| DoseLog | `dose` | **Deterministic id** = hash(medicationId, date, time). Two devices confirming the same dose produce the same id, so no duplicate. If they disagree (taken vs skipped), the latest HLC wins and the history keeps both events. |
| StockEvent | `estoque` | **Append-only**, random UUID per event, never edited. Stock = sum of events, so offline purchases on two phones both count, with no double count. |
| Purchases, price records | inside `medicamento` / `relato` | Append-only |
| Deletions | any | Tombstone (`deleted = true`), kept 90 days for devices that were offline |

Sync loop (outbox and inbox):

1. Each local change goes into an *outbox* with its HLC.
2. When online: upload `record` rows, `upsert` by id, and only if the incoming HLC is newer (checked by an RLS-safe
   function).
3. Download changes with `hlc > last_seen`, decrypt, merge, apply locally.
4. Idempotent: replaying an upload changes nothing (same id, same HLC).

**Required before sync:**

- Every record carries `id` (UUID; `crypto.randomUUID()` is already used), `updatedAt` (HLC), `deviceId` and
  `deleted`.
- Medication stock becomes **derived** from the ledger, not stored, because two offline devices can't both set
  `stock`. V0.4's ledger already reconstructs it (tested).

### Family and caregivers

- `household`: one per family.
- `membership(user, household, role)` with roles `titular` (owner), `cuidador` (read/write the profiles granted),
  `leitor` (read-only).
- Optional per-profile grants (a caregiver sees only "Mãe").
- Invitations are e-mail links. Accepting creates a key pair; the inviter's device wraps HK for the new member
  (*the server can't do it*).
- Removing a member deletes the membership and grant, then rotates HK.
- RLS: a row is visible only to members of its household; writes only for `titular` and `cuidador`.

### Consent (LGPD art. 11)

- Account creation and sync require explicit, specific consent for health data, with versioned text.
- `consent(user, version, scope, granted_at, revoked_at)`.
- Revoking sync consent deletes the cloud copy (local data stays).
- Caregiver invitations show what will be shared, and with whom.

### Account deletion and export

- **Delete account (in the app):** removes `record`, `key_grant`, `membership`, `consent` and the auth user. The
  household is deleted if no members remain. Local data stays on the phone unless the person also uses "Apagar todos
  os dados".
- **Export:** the existing password-encrypted backup (portable, independent of the account).

### Affiliates

- Price offers stay static, public files built server-side from feeds.
- The app never sends account ids, medicines or any health data to pharmacies or affiliate networks.
- The offers pipeline runs in a separate project or schema with **no access** to `app.*`.

## 4. Supabase evaluation

| Need | Supabase | Notes |
|---|---|---|
| Postgres + RLS | ✅ | Policies in the draft SQL |
| E-mail sign-in | ✅ | Production needs a custom SMTP provider for reliable delivery (verify current built-in limits) |
| Sign in with Apple | ✅ | “Supabase Auth supports using Sign in with Apple on the web and in native apps for iOS, macOS, watchOS or tvOS.” Native iOS flow: `signInWithIdToken` with a nonce. |
| Brazil data residency | ✅ | “South America (São Paulo)sa-east-1” is an available region. Supabase is a US company, so a processor agreement (DPA) and an international-transfer review are still needed. |
| Free plan (development only) | ✅ | “There’s a cap of 50,000 monthly active users, a 500 MB database size, 5 GB egress, and 1 GB file storage.” “Free projects are paused after 1 week of inactivity. Limit of 2 active projects.” Fine for a test project; **not for real users**. |
| Production plan | Paid | “Pro - from $25/month · 100,000 monthly active users (then $0.00325 per MAU) · 8 GB disk size per project”. “On top of it you pay for your compute tier (minus a $10 credit), database storage past 8 GB, and egress past 250 GB.” |

**Estimated cost:**

- Closed beta with fewer than 100 users: the Free plan *could* hold the data. E2EE records are small, roughly
  50–200 KB per active user per year. But pausing after 7 days without activity and having no backups make it
  unsuitable for real health data.
- **Realistic production minimum: about US$25–35/month** (Pro plus the smallest compute), plus custom SMTP (often free
  at low volume).
- **Needs your approval. Nothing has been created.**

**Alternatives considered:**

- Firebase: Cloud Functions need the billing plan, and the E2EE work is the same.
- A self-hosted Postgres: more operations work.
- Cloudflare D1/Workers: no built-in auth or RLS.

Supabase remains the preferred option.

## 5. App Store notes

- If DoseCerta ever offers Google or other social login, Apple requires an equivalent privacy-preserving option.
  “Apple has revised its App Store guidelines to remove the requirement that apps using third-party log-in options such as Google, Facebook, and Twitter must also use Sign in with Apple.”
  However, they “are required to offer an “additional login service with certain privacy features.”
  E-mail-only sign-in avoids this; Sign in with Apple satisfies it.
- Apps that let people create accounts must also let them delete the account inside the app (guideline 5.1.1(v)).
  This is planned above; confirm against the current guidelines at implementation time.
- Privacy labels change from "Data Not Collected" to declaring at least e-mail and identifiers, with health data
  declared as collected unless E2EE is confirmed to qualify for the on-device-only exemption.

Sources (checked 01/12/2026):

- Supabase pricing: https://supabase.com/pricing
- Supabase regions: https://supabase.com/docs/guides/platform/regions
- Supabase Sign in with Apple: https://supabase.com/docs/guides/auth/social-login/auth-apple
- Apple login rules (2024 change): https://9to5mac.com/2024/01/27/sign-in-with-apple-rules-app-store/
- App Review Guidelines: https://developer.apple.com/app-store/review/guidelines/

## 6. Phases (each needs a go-ahead)

| Phase | What | Gate |
|---|---|---|
| 6.0 | Refactors with no cloud: HLC, `updatedAt`/`deleted`/`deviceId` on records, derived stock, outbox. Fully local, tested. | V0.5.x device tests done |
| 6.1 | Supabase **test** project (Free, sa-east-1) with fictional data only; auth by e-mail; E2EE records; one household | Your approval to create the account |
| 6.2 | Recovery code UX, device linking, caregiver invitations, key rotation | Independent crypto review |
| 6.3 | Consent screens, account deletion, privacy labels, DPA | LGPD lawyer |
| 6.4 | Production project (Pro), backups, monitoring; closed beta only | All release gates (ROADMAP) |

## 7. Open questions

1. Is E2EE health content (with server-visible metadata) treated differently under LGPD? (lawyer)
2. Recovery code vs optional key escrow: escrow is more convenient but means the operator could decrypt. (your
   decision; recommendation: no escrow)
3. Should reminders ever be sent by server push (which would need readable schedules)? Recommendation: no, keep
   local notifications.
4. Retention of tombstones and of revoked caregivers' access logs.
