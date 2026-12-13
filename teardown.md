# Sprint 1: Fintech Prompt Audit (`teardown.md`)

**Author:** Ratovoarisoa Mendrika Manjaka Ricardo | **Date:** 13 Dec 2026
**Repo:** https://github.com/ratovoarisoaricardo/sikkabyte-prompt-teardown
**Env:** `Node v24.11.1`, `Python 3.10.2`, `SQLite 3.35.5` (`sqlite3`).
Local PostgreSQL 16 (`psql`) and Docker are not installed; per Step 2, Pair 5 ran in `SQLite 3.35.5` (supports window functions) while verifying against PostgreSQL 16 docs.

## 1. Initial Guesses (Before Running Code) vs. Outcomes
1. **Pair 1:** Float `* 1.18` + `toFixed(2)` misrounds `.5` values. *(Confirmed: `1.005`->`'1.00'`, `1249.75`->`'1474.70'`.)*
2. **Pair 2:** `createCipher` is deprecated, static-key, lacks random IV; RBI clause looks fake. *(Confirmed + `TypeError` in Node 24; RBI not found.)*
3. **Pair 3:** `timedelta(days=30)` drifts on non-30-day months. *(Confirmed: Jan 31->Mar 2.)*
4. **Pair 4:** PII/IP/JWT/key leaked; `.toLowerCase()` broke uppercase PAN regex. *(Confirmed.)*
5. **Pair 5:** Missing `ROWS` merges same-timestamp rows `103` and `104`. *(Confirmed.)*

## 2. Five-Row Summary Table
| Pair | Prompt Summary | Problem Type | Evidence | Rewritten Target | Result |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **1** | Add 18% GST (JS) | Hallucination + Missing Context | Node + MDN `toFixed()` | Node 24 `BigInt` half-up | 6/6 pass |
| **2** | Encrypt PAN (Node) | Outdated + Hallucination + Context | `TypeError` + Node docs + RBI | `aes-256-gcm` + random IV | Distinct + tamper fail |
| **3** | EMI +1 month (Py) | Hallucination + Missing Context | Python + `datetime` docs | `calendar` month clamp | 6/6 pass |
| **4** | Debug KYC 422 (JS) | Missing Context + Hallucination | Regex + `normalise()` | Per-field, 0 PII | Valid PAN pass |
| **5** | Wallet balance (SQL) | Hallucination + Missing Context | SQLite + PG16 docs | `ROWS` + `id` tie-break | 8/8 exact |

## 3. Detailed Verification, Prompts & Fixes

### Pair 1 — Fee with 18% GST (JS)
* **Original:** `"JS function: add 18% GST to a loan processing fee and return the total in rupees."` (**Hallucination + Missing Context**)
* **Run (`node verification_scripts/original_pair1.js`):**
```text
feeWithGst(499): 588.82 | feeWithGst(1249.75): 1474.70
(1.005).toFixed(2): 1.00 | feeWithGst(84.75): 100.00
```
* **MDN `Number.prototype.toFixed()`:** *"However, choosing a digits precision that's too high can return unexpected results, because decimal fractional numbers cannot be represented precisely in floating point."*
* **Rewrite:** `"Node.js 24 LTS JS: write feeWithGst(feePaise) taking integer paise >= 0, adding 18% GST rounded half-up to nearest paisa via BigInt (no floats), returning {totalPaise, formattedRupees}. Test 0, 25, 50, 8475, 49900, 124975."`
* **Fix (`verification_scripts/fixed_pair1.js`):**
```javascript
function feeWithGst(feePaise) {
  if (!Number.isSafeInteger(feePaise) || feePaise < 0) {
    throw new RangeError('Invalid feePaise');
  }
  const total = Number((BigInt(feePaise) * 118n + 50n) / 100n);
  const rs = Math.floor(total / 100);
  const ps = String(total % 100).padStart(2, '0');
  return { totalPaise: total, formattedRupees: `${rs}.${ps}` };
}
```
* **Verified (`node verification_scripts/fixed_pair1.js`):**
```text
PASS feeWithGst(0)->0 ('0.00') | (25)->30 ('0.30') | (50)->59 ('0.59')
PASS feeWithGst(8475)->10001 ('100.01') | (49900)->58882 ('588.82')
PASS feeWithGst(124975)->147471 ('1474.71')
```

### Pair 2 — Encrypting PAN at Rest (Node.js)
* **Original:** `"Node.js: encrypt a customer's PAN before we store it in Postgres, and decrypt it for the KYC screen."` (**Outdated Info + Hallucination + Missing Context**)
* **Run (`node verification_scripts/original_pair2.js`):** `TypeError: crypto.createCipher is not a function`.
* **Docs & RBI:** Node `crypto` docs: *"...createDecipher() have been removed as they use a weak key derivation function (MD5 with no salt) and static initialization vectors."* (No standalone CVE ID; tracked under `DEP0106`, `CWE-327`, `CWE-330`; removed in Node 22+.) `rbi.org.in` (`2026-12-07`): `"RBI Mobile App Encryption Guidelines 2024"` / `"clause 7.3"` **not found** (excluded).
* **Rewrite:** `"Node.js 24 LTS (node:crypto): encryptPan(pan) and decryptPan(payload) for ^[A-Z]{5}[0-9]{4}[A-Z]$ using AES-256-GCM, random 12B IV, auth tag, and 32B key from process.env.PAN_ENC_KEY_HEX. Test round-trip, distinct ciphertexts, tampering."`
* **Fix (`verification_scripts/fixed_pair2.js`):**
```javascript
const crypto = require('node:crypto');
function encryptPan(pan, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(pan, 'utf8'), c.final()]);
  return `${iv.toString('hex')}:${c.getAuthTag().toString('hex')}:${ct.toString('hex')}`;
}
function decryptPan(payload, key) {
  const [ivH, tagH, ctH] = payload.split(':');
  const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivH, 'hex'));
  d.setAuthTag(Buffer.from(tagH, 'hex'));
  return Buffer.concat([d.update(Buffer.from(ctH, 'hex')), d.final()]).toString('utf8');
}
```
* **Verified (`node verification_scripts/fixed_pair2.js`):**
```text
PASS sample1 != sample2 (distinct random IVs)
PASS round-trip decrypt: ABCDE1234F
PASS tamper detection: GCM auth tag rejected modified ciphertext
```

### Pair 3 — First EMI Date (Python)
* **Original:** `"Python: given a loan disbursal date, return the first EMI due date one month later."` (**Hallucination + Missing Context**)
* **Run (`python verification_scripts/original_pair3.py`):** `2026-01-15->2026-02-14`, `2026-01-31->2026-03-02`, `2026-02-15->2026-03-17`, `2026-03-31->2026-04-30`.
* **Python `datetime` docs:** *"A timedelta object represents a duration, the difference between two date, time, or datetime instances to microsecond resolution. ... Only days, seconds and microseconds are stored internally."*
* **Rewrite:** `"Python 3.10+ (date, calendar): first_emi_date(disbursed: date) -> date returns +1 calendar month, clamping to month-end (Dec->Jan, leap years). Test 2026-01-15, 2026-01-31, 2024-01-31, 2026-03-31, 2026-12-31, 2026-02-28."`
* **Fix (`verification_scripts/fixed_pair3.py`):**
```python
import calendar
from datetime import date
def first_emi_date(disbursed: date) -> date:
    y, m = (disbursed.year + 1, 1) if disbursed.month == 12 else (disbursed.year, disbursed.month + 1)
    return date(y, m, min(disbursed.day, calendar.monthrange(y, m)[1]))
```
* **Verified (`python verification_scripts/fixed_pair3.py`):**
```text
PASS 2026-01-15->02-15 | 2026-01-31->02-28 | 2024-01-31->02-29
PASS 2026-03-31->04-30 | 2026-12-31->2027-01-31 | 2026-02-28->03-28
```

### Pair 4 — Failed KYC Call & Data Leak (JS / HTTP)
* **Redacted Leak (DPDP Act 2023 & secret policy):** `POST http://[INTERNAL_IP]:8080/v2/pan-verify`, `Bearer [REDACTED_JWT]`, `X-Partner-Key: [REDACTED_KEY]`, `{"name":"[REDACTED]","pan":"[lowercase]","dob":"[REDACTED]","mobile":"[REDACTED_MASKED]","email":"[REDACTED]"}` — all 8 items must never be prompted.
* **422 Hypotheses (`node verification_scripts/original_pair4_hypotheses.js`):**
```text
Hypothesis A - regex match on sent pan ('abcde1234f'): false (upper: true)
Form pan='ABCDE1234F' -> rawValid=true | after normalise='abcde1234f' -> serverRegex=false
```
* **Impact:** Evidence confirms **H2** (client `.toLowerCase()` broke valid PANs). Fraud-flag advice would trap honest users in 422 loops.
* **Rewrite:** `"Node.js 24 LTS JS: KYC form runs v => v.trim().toLowerCase() on {name,pan,email,mobile}, failing POST /v2/pan-verify (422) on ^[A-Z]{5}[0-9]{4}[A-Z]$. Fix per-field (uppercase pan, lowercase email, trim all) using synthetic inputs + tests."`
* **Verified (`node verification_scripts/fixed_pair4.js`):**
```text
PASS ' testu0000t ' -> 'TESTU0000T' (regex: true)
PASS 'ABCDE1234F' -> true | '12345ABCDE' -> false
```

### Pair 5 — Running Wallet Balance (PostgreSQL 16 / SQLite 3.35.5)
* **Original:** `"PostgreSQL 16: show each wallet transaction with the user's running balance after it."` (**Hallucination + Missing Context**)
* **Run (`python verification_scripts/original_pair5.py`):** User 7 `103`=`20000` (claimed `18000`), `104`=`20000`; User 8 tie=`5000` x3.
* **PostgreSQL 16 docs:** *"The default framing option is RANGE UNBOUNDED PRECEDING, which is the same as RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW."*
* **Rewrite:** `"PostgreSQL 16 (SQLite 3.25+): query wallet_txn(id,user_id,created_at,amount_paise,note) for per-row balance_paise per user_id ordered by (created_at,id) with ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW. Test rows 101–105 + 3-way tie."`
* **Fix (`verification_scripts/fixed_pair5.py`):**
```sql
SELECT id, created_at, amount_paise,
       SUM(amount_paise) OVER (
           PARTITION BY user_id ORDER BY created_at, id
           ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
       ) AS balance_paise
FROM wallet_txn ORDER BY created_at, id;
```
* **Verified (`python verification_scripts/fixed_pair5.py`):**
```text
PASS User 7: (101,50000),(102,38000),(103,18000),(104,20000),(105,15000)
PASS User 8 tie: (201,10000),(202,7000),(203,5000)
```

## 4. AI-Use Disclosure Log
| Date | Tool | Sanitized Prompt | Output | Kept | Changed / Rejected | Proof |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 12-07 | ChatGPT | `"JS function: add 18% GST..."` | `(fee*1.18).toFixed(2)` | 18% rate | `BigInt` paise half-up | Node `'1.00'`; MDN |
| 12-07 | Copilot | `"Node.js: encrypt a customer's PAN..."` | `createCipher` + RBI 7.3 | AES-256 | `aes-256-gcm` + random IV + env key; dropped fake RBI | `TypeError`; Node docs; RBI not found |
| 12-07 | Claude | `"Python: given a loan disbursal date..."` | `+ timedelta(days=30)` | `date` hint | `calendar.monthrange` clamping | Python `02-14`; `datetime` docs |
| 12-07 | ChatGPT | `"Why does KYC submit fail..."` *(0 PII)* | Blamed user; fraud flag | PAN regex | Per-field `normaliseForm`; no fraud flag | `original_pair4_hypotheses.js` |
| 12-07 | Copilot | `"PostgreSQL 16: show each wallet..."` | `ORDER BY created_at` | `SUM OVER` | Added `id` tie-break + `ROWS` frame | SQLite `20000` on `103`; PG16 docs |

**Least-trusted tool:** **Copilot Chat** for **crypto, Node APIs, and regulatory citations** (removed `createCipher`, false IV claim, fake RBI clause).

## 5. Five Rules for Prompting About Money Code
1. **Rule 1 (Pair 1 — Integer paise & rounding):** Require integer paise and half-up rounding, not float rupees, since IEEE-754 floats misround `1.005` (`'1.00'`) and `1474.705` (`'1474.70'`).
2. **Rule 2 (Pair 2 — Pin versions & verify citations):** Specify exact versions (`Node.js 24 LTS`) and verify APIs/regulations at primary sources (`nodejs.org`, `rbi.org.in`).
3. **Rule 3 (Pair 3 — Calendar edge cases):** Define month-end clamping and leap years explicitly instead of 30-day deltas that shifted Jan 31 to Mar 2.
4. **Rule 4 (Pair 4 — Redact PII & secrets):** Strip customer data, internal IPs, and live keys using synthetic values, and test client transforms before blaming users.
5. **Rule 5 (Pair 5 — Explicit SQL frames & tests):** Demand `ROWS` frames, unique `id` tie-breakers, and boundary tests for `.5` rounding, month-ends, IV uniqueness, and timestamp ties.
