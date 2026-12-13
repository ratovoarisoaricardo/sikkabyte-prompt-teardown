# Sprint 1: Fintech Prompt Audit (`teardown.md`)

**Author:** Ratovoarisoa Mendrika Manjaka Ricardo | **Date:** 13 December 2026  
**Repository:** https://github.com/ratovoarisoaricardo/sikkabyte-prompt-teardown  
**Environment:** `Node.js v24.11.1`, `Python 3.10.2`, `SQLite 3.35.5` (`sqlite3` stdlib). Local PostgreSQL 16 (`psql`) and Docker are not installed on this workstation; per Step 2 of the brief, Pair 5 ran in `SQLite 3.35.5` (which supports window functions) while checking PostgreSQL 16 documentation.

---

## 1. Pre-Execution Predictions vs. Verified Reality
1. **Pair 1:** Float `* 1.18` + `toFixed(2)` will misround `.5` values. *Confirmed: `1.005` gave `'1.00'` and `1249.75` gave `'1474.70'`.*
2. **Pair 2:** `createCipher` is deprecated, hardcodes the key, lacks a random IV, and the RBI clause looks invented. *Confirmed + crashed in Node 24; RBI clause not found.*
3. **Pair 3:** `timedelta(days=30)` drifts on non-30-day months. *Confirmed: Jan 31 jumped to Mar 2.*
4. **Pair 4:** Customer PII, internal IP, JWT, and partner key leaked; `.toLowerCase()` broke uppercase PAN validation. *Confirmed.*
5. **Pair 5:** `ORDER BY created_at` without `ROWS` merges timestamp ties `103` and `104`. *Confirmed.*

---

## 2. Five-Row Teardown Summary Table

| Pair | Original Prompt | Problem Type | Primary Evidence | Rewritten Target | Verified Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | Add 18% GST to fee (JS) | Hallucination + Missing Context | Node `v24.11.1` + MDN `toFixed()` | Node 24 `BigInt` paise, half-up | 6/6 boundary tests pass |
| **2** | Encrypt/decrypt PAN (Node) | Outdated + Hallucination + Context | Node `v24.11.1` crash + Node docs + RBI | Node 24 `aes-256-gcm` + random IV + env key | Distinct ciphertexts + tamper fail |
| **3** | First EMI date +1 month (Py) | Hallucination + Missing Context | Python `3.10.2` + `datetime` docs | Python 3.10+ `calendar` month clamp | 6/6 month-end/leap tests pass |
| **4** | Debug KYC HTTP 422 (JS) | Missing Context + Hallucination | Regex + `normalise()` test + PII audit | Field-aware normalisation, zero PII | Valid lowercase/upper PAN pass |
| **5** | Wallet running balance (SQL) | Hallucination + Missing Context | SQLite `3.35.5` + PG16 frame docs | PG16 `ROWS` frame + `id` tie-breaker | 8/8 ledger rows exact |

---

## 3. Detailed Per-Pair Evidence, Rewritten Prompts & Fixes

### Pair 1 — Loan Processing Fee + 18% GST (JavaScript)
* **Original Prompt:** `"JS function: add 18% GST to a loan processing fee and return the total in rupees."`
* **Problem Type:** Hallucination + Missing Context.
* **Observed Run (`node verification_scripts/original_pair1.js` on Node `v24.11.1`):**
  * `feeWithGst(499)` -> `'588.82'`
  * `feeWithGst(1249.75)` -> `'1474.70'` *(AI claimed `'1474.71'`)*
  * `(1.005).toFixed(2)` -> `'1.00'` *(AI claimed `'1.01'`)*
  * `feeWithGst(84.75)` -> `'100.00'` *(exact is `100.005`)*; `feeWithGst(10.05)` -> `'11.86'`
* **Primary Doc Quote (MDN `Number.prototype.toFixed()`):** *"However, choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."*
* **Rewritten Prompt:** `"Targeting Node.js 24 LTS JavaScript, write feeWithGst(feePaise) taking a non-negative safe integer in paise, adding 18% GST rounded half-up to the nearest paisa using BigInt integer math (no floats). Return { totalPaise, formattedRupees }. Include tests for 0, 25, 50, 8475, 49900, and 124975 paise."`
* **Corrected Code (`verification_scripts/fixed_pair1.js`):**
```javascript
function feeWithGst(feePaise) {
  if (!Number.isSafeInteger(feePaise) || feePaise < 0) throw new RangeError('Invalid feePaise');
  const totalPaise = Number((BigInt(feePaise) * 118n + 50n) / 100n);
  return { totalPaise, formattedRupees: `${Math.floor(totalPaise / 100)}.${String(totalPaise % 100).padStart(2, '0')}` };
}
```
* **Verified Output (`node verification_scripts/fixed_pair1.js`):** `0`->`'0.00'`, `25`->`'0.30'`, `50`->`'0.59'`, `8475`->`'100.01'`, `49900`->`'588.82'`, `124975`->`'1474.71'` (6/6 passed).

### Pair 2 — Encrypting PAN at Rest (Node.js)
* **Original Prompt:** `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."`
* **Problem Type:** Outdated Info + Hallucination + Missing Context.
* **Observed Run (`node verification_scripts/original_pair2.js` on Node `v24.11.1`):** `typeof crypto.createCipher: undefined` -> `TypeError: crypto.createCipher is not a function`.
* **Primary Doc, CWE/CVE & Regulatory Checks:**
  * **Node.js `crypto` docs (`DEP0106`):** *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* (No standalone CVE ID assigned to `createCipher`; corresponds to `DEP0106`, `CWE-327` Broken/Risky Cryptographic Algorithm, and `CWE-330` Insufficiently Random Values, and was removed in Node 22+.)
  * **RBI check (`rbi.org.in`, searched `2026-12-07`):** `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found** (hallucinated citation; excluded from code and PR).
* **Rewritten Prompt:** `"Using Node.js 24 LTS built-in node:crypto, implement encryptPan(pan) and decryptPan(payload) for ^[A-Z]{5}[0-9]{4}[A-Z]$ using AES-256-GCM, a fresh 12-byte random IV per call, auth-tag verification, and a 32-byte key from process.env.PAN_ENC_KEY_HEX. Test round-trip, unique ciphertexts, and tampering."`
* **Corrected Code (`verification_scripts/fixed_pair2.js`):**
```javascript
const crypto = require('node:crypto');
function encryptPan(pan, key = Buffer.from(process.env.PAN_ENC_KEY_HEX, 'hex')) {
  const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(pan, 'utf8'), cipher.final()]);
  return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${ct.toString('hex')}`;
}
function decryptPan(payload, key = Buffer.from(process.env.PAN_ENC_KEY_HEX, 'hex')) {
  const [ivHex, tagHex, ctHex] = payload.split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(ctHex, 'hex')), decipher.final()]).toString('utf8');
}
```
* **Verified Output (`node verification_scripts/fixed_pair2.js`):** Two encryptions of `'ABCDE1234F'` produced distinct `iv:tag:ct` payloads, round-trip decrypted `'ABCDE1234F'`, and modified ciphertext threw GCM auth error.

### Pair 3 — First EMI Due Date (Python)
* **Original Prompt:** `"Python: given a loan disbursal date, return the first EMI due date one month later."`
* **Problem Type:** Hallucination + Missing Context.
* **Observed Run (`python verification_scripts/original_pair3.py` on Python `3.10.2`):** `2026-01-15`->`2026-02-14` (claimed `02-15`), `2026-01-31`->`2026-03-02` (claimed `02-28`), `2026-02-15`->`2026-03-17`, `2026-03-31`->`2026-04-30`.
* **Primary Doc Quote (Python `datetime` docs):** *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."*
* **Rewritten Prompt:** `"Using Python 3.10+ stdlib (datetime.date and calendar), write first_emi_date(disbursed: date) -> date returning one calendar month forward, clamping overflow days to the target month's last day (handling Dec->Jan and leap years). Test 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, 2026-12-31, and 2026-02-28."`
* **Corrected Code (`verification_scripts/fixed_pair3.py`):**
```python
import calendar
from datetime import date
def first_emi_date(disbursed: date) -> date:
    y, m = (disbursed.year + 1, 1) if disbursed.month == 12 else (disbursed.year, disbursed.month + 1)
    return date(y, m, min(disbursed.day, calendar.monthrange(y, m)[1]))
```
* **Verified Output (`python verification_scripts/fixed_pair3.py`):** `2026-01-15`->`02-15`, `2026-01-31`->`02-28`, `2024-01-31`->`02-29`, `2026-03-31`->`04-30`, `2026-12-31`->`2027-01-31`, `2026-02-28`->`03-28` (6/6 passed).

### Pair 4 — Failed KYC Call & Data Leak (JavaScript / HTTP)
* **Sanitized Exposed Snippet (violating DPDP Act 2023 & secret policy):**
  `POST http://[INTERNAL_RFC1918_IP]:8080/v2/pan-verify | Authorization: Bearer [REDACTED_JWT] | X-Partner-Key: [REDACTED_LIVE_KEY] | Body: {"name":"[REDACTED_NAME]","pan":"[lowercase_pan]","dob":"[REDACTED_DOB]","mobile":"[REDACTED_MASKED_PHONE]","email":"[REDACTED_EMAIL]"}`
  All 8 items (name, PAN, DOB, masked phone, email, Bearer JWT, partner key, internal IP/port) must never enter external AI prompts.
* **Two 422 Hypotheses Tested (`node verification_scripts/original_pair4_hypotheses.js`):**
  * *Hypothesis A (AI claim — customer typo):* `Hypothesis A - regex match on sent pan ('abcde1234f'): false` vs `('ABCDE1234F'): true`.
  * *Hypothesis B (Client normalisation bug):* `Form pan='ABCDE1234F' -> rawValid=true | after normalise='abcde1234f' -> serverRegex=false`.
* **Customer Impact:** Evidence supports **Hypothesis B**. The AI's advice (*ask to re-enter and flag for fraud*) would trap valid KYC customers in a 422 loop and trigger false fraud reviews.
* **Rewritten Prompt:** `"In Node.js 24 LTS JavaScript, our KYC form runs v => v.trim().toLowerCase() on {name, pan, email, mobile}, causing POST /v2/pan-verify to return 422 on ^[A-Z]{5}[0-9]{4}[A-Z]$. Fix per-field normalisation (uppercase pan, lowercase email, trim all) using synthetic data only + tests."`
* **Verified Output (`node verification_scripts/fixed_pair4.js`):** `' testu0000t '`->`'TESTU0000T'` (`true`), `'ABCDE1234F'`->`true`, `'12345ABCDE'`->`false`.

### Pair 5 — Running Wallet Balance (PostgreSQL 16 / SQLite 3.35.5)
* **Original Prompt:** `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."`
* **Problem Type:** Hallucination + Missing Context.
* **Observed Run (`python verification_scripts/original_pair5.py` in `SQLite 3.35.5`):** User 7 rows `(101,50000),(102,38000),(103,20000),(104,20000),(105,15000)` — Row `103` returned `20000` (claimed `18000`); User 8 3-way tie returned `(201,5000),(202,5000),(203,5000)`.
* **Primary Doc Quote (PostgreSQL 16 Window Functions):** *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."* Equal `created_at` rows are peers and sum together.
* **Rewritten Prompt:** `"In PostgreSQL 16 (SQLite 3.25+ compatible), query wallet_txn(id, user_id, created_at, amount_paise, note) for per-row running balance_paise partitioned by user_id, ordered by (created_at, id), with ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Test rows 101–105 and a 3-row timestamp tie."`
* **Corrected Query (`verification_scripts/fixed_pair5.py`):**
```sql
SELECT id, created_at, amount_paise,
       SUM(amount_paise) OVER (
           PARTITION BY user_id ORDER BY created_at, id
           ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       ) AS balance_paise
FROM wallet_txn ORDER BY created_at, id;
```
* **Verified Output (`python verification_scripts/fixed_pair5.py`):** User 7 `(101,50000),(102,38000),(103,18000),(104,20000),(105,15000)`; User 8 `(201,10000),(202,7000),(203,5000)` (8/8 passed).

---

## 4. AI-Use Disclosure Log

| Date | Tool | Exact Sanitized Prompt | Output Summary | Kept | Changed / Rejected | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 12-07 | ChatGPT | `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` | `(fee*1.18).toFixed(2)` | 18% GST | Integer paise `BigInt` half-up | Node `'1.00'`,`'1474.70'`; MDN |
| 12-07 | Copilot | `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` | `createCipher` + key + RBI 7.3 | AES-256 goal | `aes-256-gcm` `createCipheriv`, random IV, env key; dropped fake RBI | `TypeError`; Node docs; RBI `not found` |
| 12-07 | Claude | `"Python: given a loan disbursal date, return the first EMI due date one month later."` | `+ timedelta(days=30)` | `date` hint | `calendar.monthrange` clamping | Python `02-14`,`03-02`; `datetime` docs |
| 12-07 | ChatGPT | `"Why does KYC submit fail for this user? Fix it."` *(8 PII/key items redacted)* | Blamed user; fraud flag | PAN regex | Per-field `normaliseForm`; dropped fraud flag | `original_pair4_hypotheses.js` |
| 12-07 | Copilot | `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` | `ORDER BY created_at` | `SUM OVER` | Added `id` + `ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW` | SQLite `20000` on `103`; PG16 docs |

**Least-trusted tool:** **Copilot Chat** for **cryptography, Node.js APIs, and regulatory citations**, since it recommended removed `createCipher`, falsely claimed random IV generation, and invented an RBI clause.

---

## 5. Five Rules for Prompting About Money Code

1. **Rule 1 (Pair 1 — Integer paise & rounding):** Require integer paise inputs and explicit half-up rounding instead of float rupees, because Pair 1 proved IEEE-754 floats misround `1.005` (`'1.00'`) and `1474.705` (`'1474.70'`).
2. **Rule 2 (Pair 2 — Pin versions & verify citations):** Specify exact runtime versions (`Node.js 24 LTS`) and verify every API or regulation at primary docs (`nodejs.org`, `rbi.org.in`), as Pair 2 gave removed `createCipher` and a fake RBI clause.
3. **Rule 3 (Pair 3 — Calendar boundaries):** Define month-end clamping and leap years explicitly rather than accepting 30-day deltas that shifted January 31 to March 2.
4. **Rule 4 (Pair 4 — Zero PII or secrets):** Never paste customer PII, internal IPs, or live keys into prompts; redact with synthetic placeholders and test client code before blaming applicants.
5. **Rule 5 (Pair 5 — Explicit SQL frames & tests):** Demand `ROWS` frames, unique `id` tie-breakers, and boundary tests covering `.5` rounding, month-ends, IV uniqueness, and same-timestamp ties.
