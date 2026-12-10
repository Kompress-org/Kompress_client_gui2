# Offline-First Encrypted Vault & Banking-Style App Lock

- **Status:** Planned future rewrite — **principle only, not implemented yet**
- **Tracking issue:** #10
- **Applies to:** Desktop (`client-gui2`) and Android (`client-gui2` + `kompress-app`)

## Why this exists

KOMPRESS is accounting and business software handling sensitive financial records. Two real-world needs must work together:

1. **Banking-style security on every device (Desktop + Android):** Stay signed in across restarts, but keep the app behind fast local unlock (biometrics / OS unlock / app PIN) with automatic lock when idle or backgrounded.
2. **Offline continuity when the server is unreachable:** If the server is down or a phone has no signal at a customer site, the user must still be able to unlock the app locally, view cached session/reference data, and issue a new record (such as an invoice). The record is flushed into encrypted local storage and synced to the server once connectivity returns.

Because offline work puts real accounting data on the device and requires unlocking without internet, **credential storage and offline local storage must be one unified system**.

---

## Core Principle

### 1. Three app states instead of two

| State | On disk | In RAM | Needs server? |
|---|---|---|---|
| **Signed Out** | No local vault | Nothing | Yes (initial login + 2FA) |
| **Locked** | Encrypted vault (session + cache + outbox) | Key wiped | **No** |
| **Unlocked (Online / Offline)** | Same encrypted vault | Local Vault Key | **No** (syncs automatically when reachable) |

- Idle timeout or app backgrounding moves `Unlocked → Locked` (never signs out and never loses unsynced work).
- Explicit Sign Out revokes the server session and wipes the local vault (after warning if unsynced items exist).

### 2. One Local Vault Key per device

When a user signs in and enables persistent/offline access on a device, the client generates a random 256-bit **Local Vault Key**:

```text
[ OS Biometric / Device Unlock / App PIN ]   <- thin platform-specific gate
                    │ unlocks locally (works 100% offline)
                    ▼
           [ Local Vault Key ]               <- RAM only while Unlocked
                    │ decrypts
                    ├──► Server session (refresh token + cached user/role/permissions)
                    └──► Local encrypted database
                           ├── Bounded read cache (schemas, customers, items, tax/currency rules)
                           └── Offline outbox (queued invoices / records pending sync)
```

Platform unlock gates (all work offline):
- **Android:** `AndroidKeyStore` key with `setUserAuthenticationRequired(true)` + `BiometricPrompt` (`CryptoObject`).
- **macOS:** Apple Keychain + Touch ID / password (`LocalAuthentication`).
- **Windows:** Windows Hello + Credential Manager / DPAPI.
- **Linux & universal fallback:** Local App PIN (Argon2-wrapped vault key with failed-attempt wipe limit).

### 3. End-to-end offline invoice flow

1. **Online setup:** User signs in; client caches active profile metadata, table definitions, customers, items, and tax/currency rules into the encrypted local DB.
2. **Server unreachable:** User opens the app → local biometric/PIN unlock releases the Local Vault Key with **zero network calls** → app opens in **Offline Mode** showing cached session state.
3. **Create & save offline:** User fills in customer + invoice details and saves → client writes an encrypted **Outbox operation** (with a client-generated `operation_id` UUID) and displays the record as **Pending sync**.
4. **Reconnect & sync:** When the server becomes reachable, the client uses the saved refresh token to obtain a fresh access token and flushes the Outbox in order.
5. **Expired/revoked session while offline:** Never discard unsynced Outbox records. Keep them encrypted locally, prompt the user to sign in again, and flush once re-authenticated as the same user on the same server.

### 4. Accounting safeguards required before implementation

- **Idempotency:** Every queued operation carries a client-generated `operation_id` UUID so retries after network drops can never create duplicate invoices.
- **Invoice numbering:** Decide between (a) temporary local draft ID replaced by the server's sequential legal number on sync, or (b) per-device/register number series (e.g. `M1-2026-0001`) when final offline numbers are required.
- **Conflict / rejection queue:** Server rejections (closed accounting period, missing stock, changed permissions, script validation failure) move the item to an explicit **Needs review** queue with the server's error — never silently dropped.
- **Backup exclusion:** Encrypted vault files and keys must stay excluded from Android cloud backups and device transfers (`allowBackup="false"` + `data_extraction_rules.xml`).

---

## Compatibility with current codebase

The interim baseline keeps desktop on OS `keyring` and Android on hardware-backed `AndroidKeyStore` (AES-256-GCM) behind `kompress_app::secret_vault::SecretVault`. When this rewrite begins:
- The Local Vault Key replaces storing only the raw refresh token inside `SecretVault`.
- Android's `AndroidKeystoreVault` adds a biometric-gated key version alongside the current `v1` key.
- Desktop adds platform unlock wrappers feeding the same `SecretVault` / state machine in `kompress-app`.

## Open decisions to resolve before coding

- [ ] Offline invoice numbering: server-assigned on sync vs. per-device number series.
- [ ] Offline write scope: create/queue new records only vs. editing existing server records.
- [ ] Linux desktop unlock default: App PIN vs. optional Polkit/Secret Service integration.
