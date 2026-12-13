# Sprint 1: Fintech Prompt Audit (`teardown.md`)

**Author:** Ratovoarisoa Mendrika Manjaka Ricardo | **Date:** 13 Dec 2026 | **Repo:** https://github.com/ratovoarisoaricardo/sikkabyte-prompt-teardown  
**Env:** `Node v24.11.1`, `Python 3.10.2`, `SQLite 3.35.5` (`sqlite3`). Local PostgreSQL 16 (`psql`) and Docker are not installed; per Step 2, Pair 5 ran in `SQLite 3.35.5` (supports window functions) while verifying against PostgreSQL 16 docs.

## 1. Initial Guesses (Before Running Code) vs. Outcomes
1. **Pair 1:** Float `* 1.18` + `toFixed(2)` will misround `.5` values. *Confirmed (`1.005`->`'1.00'`, `1249.75`->`'1474.70'`).*
2. **Pair 2:** `createCipher` is deprecated, static-key, lacks random IV; RBI clause looks fake. *Confirmed (`TypeError` in Node 24; RBI clause not found).*
3. **Pair 3:** `timedelta(days=30)` drifts on non-30-day months. *Confirmed (Jan 31->Mar 2).*
4. **Pair 4:** PII/IP/JWT/key leaked; `.toLowerCase()` broke uppercase PAN regex. *Confirmed.*
5. **Pair 5:** Missing `ROWS` merges same-timestamp rows `103` and `104`. *Confirmed.*

## 2. Five-Row Summary Table
| Pair | Original Prompt | Problem Type | Key Evidence | Rewritten Target | Verified Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | Add 18% GST to fee (JS) | Hallucination + Missing Context | Node `v24.11.1` + MDN `toFixed()` | Node 24 `BigInt` paise half-up | 6/6 boundary tests pass |
| **2** | Encrypt/decrypt PAN (Node) | Outdated + Hallucination + Context | `TypeError` + Node docs + RBI | Node 24 `aes-256-gcm` + random IV | Distinct ciphertexts + tamper fail |
| **3** | First EMI +1 month (Py) | Hallucination + Missing Context | Python `3.10.2` + `datetime` docs | Python 3.10+ `calendar` clamp | 6/6 month-end/leap tests pass |
| **4** | Debug KYC 422 (JS) | Missing Context + Hallucination | Regex + `normalise()` + PII audit | Per-field normalisation, 0 PII | Valid lower/upper PAN pass |
| **5** | Wallet balance (SQL) | Hallucination + Missing Context | SQLite `3.35.5` + PG16 docs | PG16 `ROWS` + `id` tie-breaker | 8/8 ledger rows exact |

## 3. Detailed Per-Pair Verification, Prompts & Fixes

### Pair 1 — Fee with 18% GST (JS)
* **Original:** `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` (**Hallucination + Missing Context**)
* **Run (`node verification_scripts/original_pair1.js`):** `499`->`'588.82'`, `1249.75`->`'1474.70'` (claimed `'1474.71'`), `(1.005).toFixed(2)`->`'1.00'` (claimed `'1.01'`), `84.75`->`'100.00'`, `10.05`->`'11.86'`.
* **MDN `Number.prototype.toFixed()` quote:** *"However, choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."*
* **Rewrite:** `"Node.js 24 LTS JS: write feeWithGst(feePaise) taking non-negative safe integer paise, adding 18% GST rounded half-up to nearest paisa via BigInt (no floats), returning {totalPaise, formattedRupees}. Test 0, 25, 50, 8475, 49900, 124975 paise."`
* **Fix (`verification_scripts/fixed_pair1.js`):**
```javascript
function feeWithGst(feePaise) {
  if (!Number.isSafeInteger(feePaise) || feePaise < 0) throw new RangeError('Invalid feePaise');
  const totalPaise = Number((BigInt(feePaise) * 118n + 50n) / 100n);
  return { totalPaise, formattedRupees: `${Math.floor(totalPaise / 100)}.${String(totalPaise % 100).padStart(2, '0')}` };
}
```
* **Verified (`node verification_scripts/fixed_pair1.js`):** `0`->`'0.00'`, `25`->`'0.30'`, `50`->`'0.59'`, `8475`->`'100.01'`, `49900`->`'588.82'`, `124975`->`'1474.71'` (6/6 passed).

### Pair 2 — Encrypting PAN at Rest (Node.js)
* **Original:** `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` (**Outdated Info + Hallucination + Missing Context**)
* **Run (`node verification_scripts/original_pair2.js`):** `typeof crypto.createCipher: undefined` -> `TypeError: crypto.createCipher is not a function`.
* **Primary Docs & RBI Check:**
  * **Node `crypto` docs:** *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* (No standalone CVE ID; tracked under `DEP0106`, `CWE-327`, `CWE-330`; removed in Node 22+.)
  * **`rbi.org.in` (`2026-12-07`):** `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found** (excluded from code/PR).
* **Rewrite:** `"Node.js 24 LTS (node:crypto): implement encryptPan(pan) and decryptPan(payload) for ^[A-Z]{5}[0-9]{4}[A-Z]$ using AES-256-GCM, 12-byte random IV, auth tag, and 32-byte key from process.env.PAN_ENC_KEY_HEX. Test round-trip, distinct ciphertexts, and tampering."`
* **Fix (`verification_scripts/fixed_pair2.js`):**
```javascript
const crypto = require('node:crypto');
function encryptPan(pan, key = Buffer.from(process.env.PAN_ENC_KEY_HEX, 'hex')) {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(pan, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ct.toString('hex')}`;
}
function decryptPan(payload, key = Buffer.from(process.env.PAN_ENC_KEY_HEX, 'hex')) {
  const [ivH, tagH, ctH] = payload.split(':');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivH, 'hex'));
  d.setAuthTag(Buffer.from(tagH, 'hex'));
  return Buffer.concat([d.update(Buffer.from(ctH, 'hex')), d.final()]).toString('utf8');
}
```
* **Verified (`node verification_scripts/fixed_pair2.js`):** 2 encryptions of `'ABCDE1234F'` differed, decrypt returned `'ABCDE1234F'`, tampered ciphertext failed GCM auth.

### Pair 3 — First EMI Date (Python)
* **Original:** `"Python: given a loan disbursal date, return the first EMI due date one month later."` (**Hallucination + Missing Context**)
* **Run (`python verification_scripts/original_pair3.py`):** `2026-01-15`->`02-14` (claimed `02-15`), `2026-01-31`->`03-02` (claimed `02-28`), `02-15`->`03-17`, `03-31`->`04-30`.
* **Python `datetime` docs quote:** *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."*
* **Rewrite:** `"Python 3.10+ stdlib (date, calendar): write first_emi_date(disbursed: date) -> date returning +1 calendar month, clamping overflow to month-end (Dec->Jan, leap years). Test 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, 2026-12-31, 2026-02-28."`
* **Fix (`verification_scripts/fixed_pair3.py`):**
```python
import calendar
from datetime import date
def first_emi_date(disbursed: date) -> date:
    y, m = (disbursed.year + 1, 1) if disbursed.month == 12 else (disbursed.year, disbursed.month + 1)
    return date(y, m, min(disbursed.day, calendar.monthrange(y, m)[1]))
```
* **Verified (`python verification_scripts/fixed_pair3.py`):** `01-15`->`02-15`, `01-31`->`02-28`, `2024-01-31`->`02-29`, `03-31`->`04-30`, `12-31`->`2027-01-31`, `02-28`->`03-28` (6/6 passed).

### Pair 4 — Failed KYC Call & Data Leak (JS / HTTP)
* **Sanitized Exposed Snippet (violating DPDP Act 2023 & secret policy):** `POST http://[INTERNAL_IP]:8080/v2/pan-verify | Authorization: Bearer [REDACTED_JWT] | X-Partner-Key: [REDACTED_KEY] | Body: {"name":"[REDACTED]","pan":"[lowercase_pan]","dob":"[REDACTED]","mobile":"[REDACTED_MASKED]","email":"[REDACTED]"}` — 8 items (name, PAN, DOB, masked phone, email, JWT, partner key, internal IP) must never be prompted.
* **422 Hypotheses (`node verification_scripts/original_pair4_hypotheses.js`):**
  * *H1 (AI claim — user typo):* `Hypothesis A - regex match on sent pan ('abcde1234f'): false` vs `('ABCDE1234F'): true`.
  * *H2 (Client bug):* `Form pan='ABCDE1234F' -> rawValid=true | after normalise='abcde1234f' -> serverRegex=false`.
* **Impact:** **H2** is proven. AI's fraud-flag advice would lock honest KYC users in 422 loops and trigger false fraud flags.
* **Rewrite:** `"Node.js 24 LTS JS: KYC form runs v => v.trim().toLowerCase() on {name, pan, email, mobile}, failing POST /v2/pan-verify (422) on ^[A-Z]{5}[0-9]{4}[A-Z]$. Fix per-field normalisation (uppercase pan, lowercase email, trim all) with synthetic placeholders + tests."`
* **Verified (`node verification_scripts/fixed_pair4.js`):** `' testu0000t '`->`'TESTU0000T'` (`true`), `'ABCDE1234F'`->`true`, `'12345ABCDE'`->`false`.

### Pair 5 — Running Wallet Balance (PostgreSQL 16 / SQLite 3.35.5)
* **Original:** `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` (**Hallucination + Missing Context**)
* **Run (`python verification_scripts/original_pair5.py` in `SQLite 3.35.5`):** User 7 `(101,50000),(102,38000),(103,20000),(104,20000),(105,15000)` — Row `103` gave `20000` (claimed `18000`); User 8 tie gave `(201,5000),(202,5000),(203,5000)`.
* **PostgreSQL 16 docs quote:** *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."* Equal `created_at` timestamps sum together.
* **Rewrite:** `"PostgreSQL 16 (SQLite 3.25+ compatible): query wallet_txn(id, user_id, created_at, amount_paise, note) for per-row balance_paise per user_id ordered by (created_at, id) with ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Test rows 101–105 + 3-way tie."`
* **Fix (`verification_scripts/fixed_pair5.py`):**
```sql
SELECT id, created_at, amount_paise,
       SUM(amount_paise) OVER (
           PARTITION BY user_id ORDER BY created_at, id
           ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       ) AS balance_paise
FROM wallet_txn ORDER BY created_at, id;
```
* **Verified (`python verification_scripts/fixed_pair5.py`):** User 7 `(101,50000),(102,38000),(103,18000),(104,20000),(105,15000)`; User 8 `(201,10000),(202,7000),(203,5000)` (8/8 passed).

## 4. AI-Use Disclosure Log
| Date | Tool | Exact Sanitized Prompt | Output | Kept | Changed / Rejected | Proof |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 12-07 | ChatGPT | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | `(fee*1.18).toFixed(2)` | 18% rate | Integer paise `BigInt` half-up | Node `'1.00'`,`'1474.70'`; MDN |
| 12-07 | Copilot | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | `createCipher` + key + RBI 7.3 | AES-256 | `aes-256-gcm` `createCipheriv`, random IV, env key; dropped fake RBI | `TypeError`; Node docs; RBI not found |
| 12-07 | Claude | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | `+ timedelta(days=30)` | `date` hint | `calendar.monthrange` clamping | Python `02-14`,`03-02`; `datetime` docs |
| 12-07 | ChatGPT | `"Why does KYC submit fail for this user? Fix it."` *(8 PII/key items redacted)* | Blamed user; fraud flag | PAN regex | Per-field `normaliseForm`; dropped fraud flag | `original_pair4_hypotheses.js` |
| 12-07 | Copilot | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | `ORDER BY created_at` | `SUM OVER` | Added `id` + `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` | SQLite `20000` on `103`; PG16 docs |

**Least-trusted tool:** **Copilot Chat** for **crypto, Node APIs, and regulatory citations** (removed `createCipher`, false IV claim, fake RBI clause).

## 5. Five Rules for Prompting About Money Code
1. **Rule 1 (Pair 1 — Integer paise & rounding):** Require integer paise and half-up rounding instead of float rupees, as IEEE-754 floats misround `1.005` (`'1.00'`) and `1474.705` (`'1474.70'`).
2. **Rule 2 (Pair 2 — Pin versions & verify citations):** Lock runtime versions (`Node.js 24 LTS`) and check primary docs (`nodejs.org`, `rbi.org.in`) before trusting APIs or regulations.
3. **Rule 3 (Pair 3 — Calendar edge cases):** Define month-end clamping and leap years explicitly rather than 30-day deltas that turned Jan 31 into Mar 2.
4. **Rule 4 (Pair 4 — Redact PII & secrets):** Strip customer data, internal IPs, and live keys using synthetic values, and test client transforms before blaming users.
5. **Rule 5 (Pair 5 — Explicit SQL frames & tests):** Demand `ROWS` frames, `id` tie-breakers, and boundary tests for `.5` rounding, month-ends, IV uniqueness, and timestamp ties.
